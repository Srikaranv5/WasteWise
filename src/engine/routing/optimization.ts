import { DAY_MINUTES, fleet } from '../../domain/config'
import type { BinSpec, City, Forecast, Policy, RoutePlan, ScenarioConfig, SimulationSnapshot, TruckRoute, TruckSpec } from '../../domain/model'
import { nextCollectionWindow, type CollectionWindow } from '../simulation/calendar'
import { distanceTolerance, roadGraph, travelMinutes, type RoadGraph } from './roads'

interface Leg { readonly nodeIds: readonly string[]; readonly km: number; readonly minutes: number }
type LegBetween = (from: string, to: string) => Leg
interface Assignment { truck: TruckSpec; bins: BinSpec[]; reservedL: number; minutes: number }
interface Insertion {
  assignment: Assignment
  index: number
  km: number
  minutes: number
}

export function routeLeg(graph: RoadGraph, speedKmh: number): LegBetween {
  const cache = new Map<string, Map<string, Leg>>()
  return (from, to) => {
    let destinations = cache.get(from)
    if (!destinations) {
      destinations = new Map()
      cache.set(from, destinations)
    }
    const cached = destinations.get(to)
    if (cached) return cached
    const path = graph.path(from, to)
    const minutes = graph.roundTravelPerLeg ? travelMinutes(path.distanceKm, speedKmh)
      : path.nodeIds.slice(1).reduce((sum, id, index) =>
        sum + travelMinutes(graph.edgeDistance(path.nodeIds[index], id), speedKmh), 0)
    const leg = { nodeIds: path.nodeIds, km: path.distanceKm, minutes }
    destinations.set(to, leg)
    return leg
  }
}

function insertion(assignment: Assignment, bin: BinSpec, index: number, depot: string, leg: LegBetween): Insertion | null {
  const { bins, truck, reservedL, minutes } = assignment
  if (reservedL + bin.capacityL > truck.capacityL) return null
  const before = bins[index - 1]?.nodeId ?? depot
  const after = bins[index]?.nodeId ?? depot
  const removed = leg(before, after)
  const arrival = leg(before, bin.nodeId)
  const departure = leg(bin.nodeId, after)
  const extraMinutes = arrival.minutes + departure.minutes - removed.minutes + truck.serviceMinutes
  if (minutes + extraMinutes > truck.maxRouteMinutes) return null
  return { assignment, index, km: arrival.km + departure.km - removed.km, minutes: extraMinutes }
}

function assign(choice: Insertion, bin: BinSpec): void {
  const { assignment } = choice
  assignment.bins.splice(choice.index, 0, bin)
  assignment.reservedL += bin.capacityL
  assignment.minutes += choice.minutes
}

const urgency: Record<Forecast['priority'], number> = { critical: 0, high: 1, watch: 2, normal: 3 }

function adaptiveOrder(
  bins: readonly BinSpec[],
  required: ReadonlySet<string>,
  forecasts: Readonly<Record<string, Forecast>>,
  snapshot: SimulationSnapshot,
  wanted: (bin: BinSpec) => boolean = (bin) => required.has(bin.id) || Boolean(forecasts[bin.id]?.eligible),
): BinSpec[] {
  const priority = (bin: BinSpec) => forecasts[bin.id]?.priority ?? 'normal'
  return bins.filter(wanted).sort((first, second) => {
    const a = forecasts[first.id]
    const b = forecasts[second.id]
    return Number(required.has(second.id)) - Number(required.has(first.id))
      || urgency[priority(first)] - urgency[priority(second)]
      || (a?.etaFullHours ?? Number.MAX_VALUE) - (b?.etaFullHours ?? Number.MAX_VALUE)
      || (snapshot.bins[second.id]?.fillL ?? 0) / second.capacityL - (snapshot.bins[first.id]?.fillL ?? 0) / first.capacityL
      || first.id.localeCompare(second.id)
  })
}

// A fixed, demand-blind nearest-neighbor sweep on the real road network.
function networkSweep(bins: readonly BinSpec[], depot: string, leg: LegBetween): BinSpec[] {
  const remaining = [...bins]
  const order: BinSpec[] = []
  let from = depot
  while (remaining.length) {
    let nearest = 0
    for (let index = 1, best = leg(from, remaining[0].nodeId).km; index < remaining.length; index += 1) {
      const candidate = leg(from, remaining[index].nodeId).km
      if (candidate + distanceTolerance >= best) continue
      nearest = index
      best = candidate
    }
    const [bin] = remaining.splice(nearest, 1)
    order.push(bin)
    from = bin.nodeId
  }
  return order
}

function traditionalOrder(city: City, snapshot: SimulationSnapshot, config: ScenarioConfig): BinSpec[] {
  const rows = [...new Set(city.nodes.map((node) => node.position.y))].sort((first, second) => first - second)
  const nodeOrder = new Map(rows.flatMap((y, row) => city.nodes.filter((node) => node.position.y === y)
    .sort((first, second) => (first.position.x - second.position.x) * (row % 2 === 0 ? 1 : -1))
    .map((node) => node.id)).map((id, index) => [id, index]))
  const sorted = [...city.bins].sort((a, b) =>
    (nodeOrder.get(a.nodeId) ?? Number.MAX_SAFE_INTEGER) - (nodeOrder.get(b.nodeId) ?? Number.MAX_SAFE_INTEGER)
      || a.id.localeCompare(b.id),
  )
  const capacityL = config.assumptions.truckCapacityL
  const largestBinL = sorted.reduce((largest, bin) => Math.max(largest, bin.capacityL), 1)
  const stride = Math.max(1, Math.min(Math.floor(sorted.length / 3), Math.floor(capacityL / largestBinL)))
  const offset = sorted.length === 0 ? 0 : Math.floor(snapshot.minute / DAY_MINUTES) * stride % sorted.length
  return [...sorted.slice(offset), ...sorted.slice(0, offset)]
}

export function improveOrder(
  bins: readonly BinSpec[],
  depot: string,
  leg: LegBetween,
  initialMinutes: number,
  maxMinutes: number,
  directed = false,
): BinSpec[] {
  const order = [...bins]
  let minutes = initialMinutes
  for (let pass = 0; pass < 12; pass += 1) {
    const reversedKm = [0]
    const reversedMinutes = [0]
    if (directed) {
      for (let index = 1; index < order.length; index += 1) {
        const from = order[index - 1].nodeId
        const to = order[index].nodeId
        const forward = leg(from, to)
        const reverse = leg(to, from)
        reversedKm.push(reversedKm[index - 1] + reverse.km - forward.km)
        reversedMinutes.push(reversedMinutes[index - 1] + reverse.minutes - forward.minutes)
      }
    }
    let best: { first: number; last: number; km: number; minutes: number } | null = null
    for (let first = 0; first < order.length - 1; first += 1) {
      for (let last = first + 1; last < order.length; last += 1) {
        const before = order[first - 1]?.nodeId ?? depot
        const after = order[last + 1]?.nodeId ?? depot
        const left = order[first].nodeId
        const right = order[last].nodeId
        const removed = [leg(before, left), leg(right, after)]
        const added = [leg(before, right), leg(left, after)]
        const deltaKm = added[0].km + added[1].km - removed[0].km - removed[1].km
          + (directed ? reversedKm[last] - reversedKm[first] : 0)
        const deltaMinutes = added[0].minutes + added[1].minutes - removed[0].minutes - removed[1].minutes
          + (directed ? reversedMinutes[last] - reversedMinutes[first] : 0)
        if (deltaKm + distanceTolerance < (best?.km ?? 0) && minutes + deltaMinutes <= maxMinutes) {
          best = { first, last, km: deltaKm, minutes: deltaMinutes }
        }
      }
    }
    if (!best) break
    order.splice(best.first, best.last - best.first + 1, ...order.slice(best.first, best.last + 1).reverse())
    minutes += best.minutes
  }
  return order
}

function materializeRoute(
  route: Assignment,
  depot: string,
  leg: LegBetween,
  forecasts: Readonly<Record<string, Forecast>>,
  snapshot: SimulationSnapshot,
  policy: Policy,
  directed: boolean,
): TruckRoute {
  const bins = policy === 'adaptive'
    ? improveOrder(route.bins, depot, leg, route.minutes, route.truck.maxRouteMinutes, directed)
    : route.bins
  let minute = snapshot.minute
  let distanceKm = 0
  let previous = depot
  const pathNodeIds = [depot]
  function travel(destination: string) {
    const path = leg(previous, destination)
    pathNodeIds.push(...path.nodeIds.slice(1))
    distanceKm += path.km
    minute += path.minutes
    previous = destination
  }
  const stops = bins.map((bin) => {
    travel(bin.nodeId)
    const fillL = snapshot.bins[bin.id]?.fillL ?? 0
    const rate = forecasts[bin.id]?.rateLPerHour ?? bin.baseRateLPerHour
    const plannedPickupL = Math.min(bin.capacityL, fillL + rate * (minute - snapshot.minute) / 60)
    const stop = {
      binId: bin.id, nodeId: bin.nodeId, plannedPickupL, arrivalMinute: minute, serviceMinutes: route.truck.serviceMinutes,
    }
    minute += route.truck.serviceMinutes
    return stop
  })
  travel(depot)
  return {
    truckId: route.truck.id, pathNodeIds, stops, distanceKm, durationMinutes: minute - snapshot.minute,
    plannedLoadL: stops.reduce((sum, stop) => sum + stop.plannedPickupL, 0), reservedLoadL: route.reservedL,
  }
}

function unassignedReason(bin: BinSpec, assignments: readonly Assignment[], depot: string, leg: LegBetween): string {
  if (assignments.length === 0) return 'No truck is available at this dispatch.'
  const canCarry = assignments.filter(({ truck }) => truck.capacityL >= bin.capacityL)
  if (canCarry.length === 0) return 'Full bin capacity exceeds every available truck’s capacity.'
  const onItsOwn = (leg(depot, bin.nodeId).minutes + leg(bin.nodeId, depot).minutes) + canCarry[0].truck.serviceMinutes
  if (canCarry.every(({ truck }) => onItsOwn > truck.maxRouteMinutes)) {
    return 'A depot round trip and service cannot fit in the shift.'
  }
  if (canCarry.every(({ truck, reservedL }) => bin.capacityL + reservedL > truck.capacityL)) {
    return 'Available trucks have insufficient reserved capacity.'
  }
  return 'No remaining insertion fits both capacity and shift duration.'
}

export function planRoutes(
  city: City,
  snapshot: SimulationSnapshot,
  forecasts: Readonly<Record<string, Forecast>>,
  config: ScenarioConfig,
  policy: Policy,
  window: CollectionWindow | undefined = nextCollectionWindow(city, config, snapshot.minute - 1),
): RoutePlan {
  const graph = roadGraph(city)
  const depot = city.depotNodeId
  const leg = routeLeg(graph, config.assumptions.truckSpeedKmh)
  const response = window?.response
  const assignments: Assignment[] = fleet(config.assumptions)
    .filter(({ id }) => (!response || id === response.truckId) && (!snapshot.trucks[id] || snapshot.trucks[id].status === 'idle'))
    .map((truck) => ({
      // A response run must be back at the depot before the next scheduled shift.
      truck: response ? { ...truck, maxRouteMinutes: Math.min(truck.maxRouteMinutes, response.untilMinute - snapshot.minute) } : truck,
      bins: [], reservedL: 0, minutes: 0,
    }))
  const schedule = config.collectionSchedule ?? city.metadata?.collection
  const required = new Set(window?.requiredBinIds)
  const available = schedule ? city.bins.filter((bin) => bin.metadata?.serviceProfile === schedule.serviceProfile
    && (schedule.serviceProfile === 'public-litter' || required.has(bin.id))) : city.bins
  const reachable = available.filter((bin) => graph.supportsDepotRoundTrip(bin.nodeId))
  // Response runs serve only bins forecast to overflow before the next scheduled shift. A fixed schedule has none due.
  const atRisk = (bin: BinSpec) => {
    const hours = forecasts[bin.id]?.etaFullHours
    return response !== undefined && hours !== null && hours !== undefined && hours * 60 <= response.untilMinute - snapshot.minute
  }
  const order = response ? (policy === 'adaptive' ? adaptiveOrder(available, required, forecasts, snapshot, atRisk) : [])
    : policy === 'adaptive' ? adaptiveOrder(available, required, forecasts, snapshot)
    : schedule ? networkSweep(reachable.filter((bin) => required.has(bin.id)), depot, leg)
    : traditionalOrder(city, snapshot, config)
  const unassignedBinIds: string[] = []
  const unassignedReasons: Record<string, string> = {}
  if (policy === 'traditional' && schedule) {
    for (const bin of available) {
      if (!required.has(bin.id) || graph.supportsDepotRoundTrip(bin.nodeId)) continue
      unassignedBinIds.push(bin.id)
      unassignedReasons[bin.id] = 'No directed depot round trip serves this road access point.'
    }
  }
  let baselineTruck = 0
  for (const bin of order) {
    if (!graph.supportsDepotRoundTrip(bin.nodeId)) {
      unassignedBinIds.push(bin.id)
      unassignedReasons[bin.id] = 'No directed depot round trip serves this road access point.'
      continue
    }
    let best: Insertion | null = null
    if (policy === 'traditional') {
      for (let index = baselineTruck; index < assignments.length; index += 1) {
        const candidate = assignments[index]
        best = insertion(candidate, bin, candidate.bins.length, depot, leg)
        if (best) {
          baselineTruck = index
          break
        }
      }
    } else {
      for (const candidate of assignments) {
        for (let index = 0; index <= candidate.bins.length; index += 1) {
          const choice = insertion(candidate, bin, index, depot, leg)
          if (choice && (!best || choice.km + distanceTolerance < best.km
            || (Math.abs(choice.km - best.km) <= distanceTolerance && choice.minutes < best.minutes))) best = choice
        }
      }
    }
    if (best) assign(best, bin)
    else {
      unassignedBinIds.push(bin.id)
      unassignedReasons[bin.id] = unassignedReason(bin, assignments, depot, leg)
    }
  }
  const routes = assignments.filter((assignment) => assignment.bins.length > 0)
    .map((assignment) => materializeRoute(assignment, depot, leg, forecasts, snapshot, policy, !graph.symmetric))
  const assigned = new Set(routes.flatMap((route) => route.stops.map(({ binId }) => binId)))
  // Urgency is counted at scheduled dispatches only, so a response run never adds to it.
  const unassignedUrgentBinIds = response ? []
    : available.filter((bin) => forecasts[bin.id]?.eligible && !assigned.has(bin.id)).map(({ id }) => id)
  const plan = {
    id: `${policy}-${snapshot.minute}`, policy, dispatchMinute: snapshot.minute, routes, unassignedBinIds, unassignedReasons,
    ...(schedule && { requiredBinIds: [...required], unassignedUrgentBinIds }),
    ...(response && { kind: 'response' as const }),
  }
  const issues = validateRoutePlan(city, config, plan)
  if (issues.length > 0) throw new Error(`Invalid plan. ${issues.join(' ')}`)
  return plan
}

export function validateRoutePlan(city: City, config: ScenarioConfig, plan: RoutePlan): string[] {
  const issues: string[] = []
  const graph = roadGraph(city)
  const bins = new Map(city.bins.map((bin) => [bin.id, bin]))
  const trucks = new Map(fleet(config.assumptions).map((truck) => [truck.id, truck]))
  const usedTrucks = new Set<string>()
  const usedBins = new Set<string>()
  for (const route of plan.routes) {
    const truck = trucks.get(route.truckId)
    if (!truck || usedTrucks.has(route.truckId)) {
      issues.push(`Invalid or duplicate truck ${route.truckId}.`)
      continue
    }
    usedTrucks.add(route.truckId)
    if (route.stops.length === 0) issues.push(`Empty route for ${route.truckId}.`)
    const leg = routeLeg(graph, truck.speedKmh)
    let minute = plan.dispatchMinute
    let reservedL = 0
    let plannedL = 0
    let distanceKm = 0
    let prior = city.depotNodeId
    const expectedPath = [prior]
    for (const stop of route.stops) {
      const bin = bins.get(stop.binId)
      if (!bin || stop.nodeId !== bin.nodeId || usedBins.has(stop.binId)) {
        issues.push(`Invalid or duplicate stop ${stop.binId}.`)
        continue
      }
      usedBins.add(stop.binId)
      const path = leg(prior, stop.nodeId)
      expectedPath.push(...path.nodeIds.slice(1))
      distanceKm += path.km
      minute += path.minutes
      if (minute !== stop.arrivalMinute || truck.serviceMinutes !== stop.serviceMinutes) {
        issues.push(`Invalid arrival or service at ${stop.binId}.`)
      }
      if (!Number.isFinite(stop.plannedPickupL) || stop.plannedPickupL < 0 || stop.plannedPickupL > bin.capacityL) {
        issues.push(`Invalid pickup at ${stop.binId}.`)
      }
      reservedL += bin.capacityL
      plannedL += stop.plannedPickupL
      minute += truck.serviceMinutes
      prior = stop.nodeId
    }
    const returnLeg = leg(prior, city.depotNodeId)
    expectedPath.push(...returnLeg.nodeIds.slice(1))
    distanceKm += returnLeg.km
    minute += returnLeg.minutes
    if (reservedL !== route.reservedLoadL || reservedL > truck.capacityL || plannedL !== route.plannedLoadL) {
      issues.push(`Invalid capacity for ${route.truckId}.`)
    }
    if (minute - plan.dispatchMinute !== route.durationMinutes || route.durationMinutes > truck.maxRouteMinutes) {
      issues.push(`Invalid shift duration for ${route.truckId}.`)
    }
    if (!Number.isFinite(route.distanceKm) || Math.abs(distanceKm - route.distanceKm) > distanceTolerance
      || route.pathNodeIds.length !== expectedPath.length || route.pathNodeIds.some((node, index) => node !== expectedPath[index])) {
      issues.push(`Invalid road geometry for ${route.truckId}.`)
    }
  }
  for (const id of plan.unassignedBinIds) {
    if (!bins.has(id) || usedBins.has(id) || !plan.unassignedReasons[id]) issues.push(`Invalid unassigned bin ${id}.`)
    usedBins.add(id)
  }
  return issues
}
