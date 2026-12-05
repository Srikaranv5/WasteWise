import type { City, Point } from '../../../domain/model'
import { roadGraph } from '../../../engine/routing/roads'
import { createRandom, shuffle } from '../../../engine/world/random'

export interface StreetArc {
  key: string
  from: string
  to: string
  line: readonly Point[]
  lengths: number[]
  length: number
  approach: number
}
export interface Signal {
  position: Point
  offset: number
}
export function green(signal: Signal, bearing: number, seconds: number) {
  const phase = (seconds + signal.offset) % 24
  return Math.abs(Math.cos(bearing)) > Math.SQRT1_2 ? phase < 10 : phase >= 12 && phase < 22
}
export function createNetwork(city: City) {
  const random = createRandom(city.seed, 72941)
  const graph = roadGraph(city)
  const degree = new Map<string, number>()
  for (const edge of city.edges) {
    for (const id of [edge.from, edge.to]) degree.set(id, (degree.get(id) ?? 0) + 1)
  }
  const junctions = shuffle(
    city.nodes.filter((n) => (degree.get(n.id) ?? 0) >= 3 && graph.supportsDepotRoundTrip(n.id)),
    random,
  )
  const signals = new Map<string, Signal>()
  junctions
    .filter((n) => (degree.get(n.id) ?? 0) >= 4)
    .slice(0, 30)
    .forEach((n) => {
      signals.set(n.id, { position: n.position, offset: random() * 24 })
    })
  const arcs = new Map<string, StreetArc>()
  function arc(from: string, to: string) {
    const key = from + '>' + to
    let entry = arcs.get(key)
    if (!entry) {
      const line = graph.edgeGeometry(from, to)
      const lengths = [0]
      for (let i = 1; i < line.length; i++)
        lengths.push(lengths[i - 1] + Math.hypot(line[i].x - line[i - 1].x, line[i].y - line[i - 1].y))
      const last = line.length - 1
      entry = {
        key,
        from,
        to,
        line,
        lengths,
        length: lengths[last],
        approach: Math.atan2(line[last].y - line[last - 1].y, line[last].x - line[last - 1].x),
      }
      arcs.set(key, entry)
    }
    return entry
  }
  const loops: StreetArc[][] = []
  for (let i = 0; i + 2 < Math.min(junctions.length, 120); i += 3) {
    const stops = junctions.slice(i, i + 3)
    const loop: StreetArc[] = []
    for (let j = 0; j < 3; j++) {
      const ids = graph.path(stops[j].id, stops[(j + 1) % 3].id).nodeIds
      for (let k = 1; k < ids.length; k++) loop.push(arc(ids[k - 1], ids[k]))
    }
    if (loop.length) loops.push(loop)
  }
  return { loops, signals }
}
export type Network = ReturnType<typeof createNetwork>
export interface Vehicle {
  id: number
  kind: number
  route: StreetArc[]
  index: number
  distance: number
  speed: number
  cruise: number
  heading: number
  x: number
  y: number
}

export function pose(v: Vehicle, delta: number) {
  const arc = v.route[v.index]
  let i = 1
  while (i < arc.lengths.length - 1 && arc.lengths[i] < v.distance) i++
  const a = arc.line[i - 1],
    b = arc.line[i]
  const length = Math.max(1e-9, arc.lengths[i] - arc.lengths[i - 1])
  const t = Math.max(0, Math.min(1, (v.distance - arc.lengths[i - 1]) / length))
  const dx = (b.x - a.x) / length,
    dy = (b.y - a.y) / length
  // Right-hand lanes meet at graph nodes. Taper lateral offset through a turn.
  const lane = 0.0017 * Math.min(1, v.distance / 0.006, (arc.length - v.distance) / 0.006)
  v.x = a.x + t * (b.x - a.x) + dy * lane
  v.y = a.y + t * (b.y - a.y) - dx * lane
  const turn = Math.atan2(dy, dx) - v.heading
  v.heading += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-delta * 16))
}
export function seedTraffic(network: Network, count: number) {
  const random = createRandom(71037, 83)
  const cars: Vehicle[] = []
  if (!network.loops.length) return cars
  for (let attempt = 0; cars.length < count && attempt < count * 32; attempt++) {
    const route = network.loops[attempt % network.loops.length]
    const index = Math.floor(random() * route.length)
    const street = route[index]
    if (street.length < 0.024) continue
    const distance = 0.008 + random() * (street.length - 0.016)
    if (cars.some((c) => c.route[c.index] === street && Math.abs(c.distance - distance) < 0.01)) continue
    const cruise = 0.006 + random() * 0.004
    const car = {
      id: cars.length,
      kind: cars.length % 3,
      index,
      distance,
      route,
      speed: cruise,
      cruise,
      heading: 0,
      x: 0,
      y: 0,
    }
    pose(car, 5)
    cars.push(car)
  }
  return cars
}

// Kilometres and real seconds. Only this renderer-owned fleet is mutable.
export function stepTraffic(
  cars: Vehicle[],
  count: number,
  signals: Network['signals'],
  seconds: number,
  delta: number,
) {
  const dt = Math.max(0, Math.min(0.08, delta))
  if (!dt) return
  const lanes = new Map<StreetArc, Vehicle[]>()
  const active = cars.slice(0, count)
  for (const car of active) {
    const arc = car.route[car.index]
    const lane = lanes.get(arc)
    if (lane) lane.push(car)
    else lanes.set(arc, [car])
  }
  for (const lane of lanes.values()) lane.sort((a, b) => b.distance - a.distance)
  const arrivals = new Map<StreetArc, Vehicle>()
  for (const [arc, lane] of lanes) {
    for (let i = 0; i < lane.length; i++) {
      const car = lane[i]
      const remaining = arc.length - car.distance
      const next = car.route[(car.index + 1) % car.route.length]
      const entering = arrivals.get(next) ?? lanes.get(next)?.at(-1)
      let clearance = i ? lane[i - 1].distance - car.distance - 0.0065 : Infinity
      if (entering) clearance = Math.min(clearance, remaining + entering.distance - 0.0065)
      const signal = signals.get(arc.to)
      if (signal && remaining >= 0.00499 && !green(signal, arc.approach, seconds))
        clearance = Math.min(clearance, remaining - 0.005)
      const target = Math.min(
        car.cruise,
        remaining < 0.013 ? 0.0055 : Infinity,
        Math.sqrt(0.005 * Math.max(0, clearance)),
      )
      car.speed += Math.max(-0.006 * dt, Math.min(0.0025 * dt, target - car.speed))
      car.distance += Math.max(0, Math.min(clearance, car.speed * dt))
      if (car.distance >= arc.length) {
        // A source intersection or bin access can split a street into sub-metre arcs.
        while (car.distance >= car.route[car.index].length) {
          car.distance -= car.route[car.index].length
          car.index = (car.index + 1) % car.route.length
          arrivals.set(car.route[car.index], car)
        }
      }
      pose(car, dt)
    }
  }
}
