import type { City, Point } from '../../domain/model'

interface Neighbor { id: string; distanceKm: number; geometry: readonly Point[] }
interface RoadPath { readonly nodeIds: readonly string[]; readonly distanceKm: number }
interface SearchResult { distances: Map<string, number>; previous: Map<string, string> }
interface QueueEntry { id: string; distance: number }

const graphs = new WeakMap<City, RoadGraph>()
export const distanceTolerance = 1e-9

export function travelMinutes(distanceKm: number, speedKmh: number): number {
  if (distanceKm === 0) return 0
  return Math.max(1, Math.ceil(distanceKm * 60 / speedKmh - distanceTolerance))
}

function precedes(a: QueueEntry, b: QueueEntry) {
  return a.distance < b.distance || (a.distance === b.distance && a.id < b.id)
}

class RoadQueue {
  private readonly entries: QueueEntry[] = []

  push(entry: QueueEntry) {
    const entries = this.entries
    let index = entries.length
    entries.push(entry)
    while (index > 0) {
      const parent = Math.floor((index - 1) / 2)
      if (!precedes(entry, entries[parent])) break
      entries[index] = entries[parent]
      index = parent
    }
    entries[index] = entry
  }

  pop(): QueueEntry | undefined {
    const entries = this.entries
    const first = entries[0]
    const last = entries.pop()
    if (!last || entries.length === 0) return first
    let index = 0
    while (index * 2 + 1 < entries.length) {
      let child = index * 2 + 1
      if (child + 1 < entries.length && precedes(entries[child + 1], entries[child])) child += 1
      if (!precedes(entries[child], last)) break
      entries[index] = entries[child]
      index = child
    }
    entries[index] = last
    return first
  }
}

function reachable(source: string, adjacency: ReadonlyMap<string, Iterable<string>>): Set<string> {
  const visited = new Set([source])
  const pending = [source]
  for (let index = 0; index < pending.length; index += 1) {
    for (const next of adjacency.get(pending[index]) ?? []) {
      if (visited.has(next)) continue
      visited.add(next)
      pending.push(next)
    }
  }
  return visited
}

export class RoadGraph {
  private readonly adjacency = new Map<string, Map<string, Neighbor>>()
  private readonly searches = new Map<string, SearchResult>()
  private readonly paths = new Map<string, Map<string, RoadPath>>()
  private readonly roundTripNodes: ReadonlySet<string>
  readonly symmetric: boolean
  readonly roundTravelPerLeg: boolean

  constructor(city: City) {
    const positions = new Map(city.nodes.map(({ id, position }) => [id, position]))
    const incoming = new Map<string, string[]>()
    this.symmetric = !city.edges.some((edge) => edge.directed)
    this.roundTravelPerLeg = city.metadata?.mode === 'geographic'
    for (const node of city.nodes) {
      if (this.adjacency.has(node.id)) throw new Error(`Duplicate road node ${node.id}.`)
      this.adjacency.set(node.id, new Map())
      incoming.set(node.id, [])
    }
    if (!this.adjacency.has(city.depotNodeId)) throw new Error('Depot must reference a road node.')
    for (const edge of city.edges) {
      const from = this.adjacency.get(edge.from)
      const to = this.adjacency.get(edge.to)
      if (!from || !to || edge.from === edge.to || !Number.isFinite(edge.distanceKm) || edge.distanceKm <= 0) {
        throw new Error(`Invalid road edge ${edge.from} to ${edge.to}.`)
      }
      if (from.has(edge.to) || (!edge.directed && to.has(edge.from))) {
        throw new Error(`Duplicate road edge ${edge.from} to ${edge.to}.`)
      }
      const geometry = edge.geometry ?? [positions.get(edge.from)!, positions.get(edge.to)!]
      from.set(edge.to, { id: edge.to, distanceKm: edge.distanceKm, geometry })
      incoming.get(edge.to)!.push(edge.from)
      if (!edge.directed) {
        to.set(edge.from, { id: edge.from, distanceKm: edge.distanceKm, geometry: [...geometry].reverse() })
        incoming.get(edge.from)!.push(edge.to)
      }
    }
    const forward = new Map([...this.adjacency].map(([id, neighbors]) => [id, neighbors.keys()]))
    const outward = reachable(city.depotNodeId, forward)
    const inward = reachable(city.depotNodeId, incoming)
    this.roundTripNodes = new Set([...outward].filter((id) => inward.has(id)))
  }

  supportsDepotRoundTrip(nodeId: string): boolean {
    return this.roundTripNodes.has(nodeId)
  }

  private edge(from: string, to: string): Neighbor {
    const edge = this.adjacency.get(from)?.get(to)
    if (!edge) throw new Error(`Missing road segment ${from} to ${to}.`)
    return edge
  }

  edgeDistance(from: string, to: string): number {
    return this.edge(from, to).distanceKm
  }

  edgeGeometry(from: string, to: string): readonly Point[] {
    return this.edge(from, to).geometry
  }

  private search(source: string): SearchResult {
    const cached = this.searches.get(source)
    if (cached) return cached
    if (!this.adjacency.has(source)) throw new Error(`Unknown road node ${source}.`)
    const distances = new Map([[source, 0]])
    const previous = new Map<string, string>()
    const queue = new RoadQueue()
    queue.push({ id: source, distance: 0 })
    for (let current = queue.pop(); current; current = queue.pop()) {
      if (current.distance !== distances.get(current.id)) continue
      for (const next of this.adjacency.get(current.id)!.values()) {
        const alternative = current.distance + next.distanceKm
        if (alternative + distanceTolerance < (distances.get(next.id) ?? Infinity)) {
          distances.set(next.id, alternative)
          previous.set(next.id, current.id)
          queue.push({ id: next.id, distance: alternative })
        }
      }
    }
    const result = { distances, previous }
    this.searches.set(source, result)
    return result
  }

  path(from: string, to: string): RoadPath {
    let destinations = this.paths.get(from)
    if (!destinations) {
      destinations = new Map()
      this.paths.set(from, destinations)
    }
    const cached = destinations.get(to)
    if (cached) return cached
    // Canonicalize sole source so inverse legs use the same edges and rounding.
    if (this.symmetric && from > to) {
      const reverse = this.path(to, from)
      const path = { nodeIds: [...reverse.nodeIds].reverse(), distanceKm: reverse.distanceKm }
      destinations.set(to, path)
      return path
    }
    const { distances, previous } = this.search(from)
    const distanceKm = distances.get(to)
    if (distanceKm === undefined) throw new Error(`No road path from ${from} to ${to}.`)
    const nodeIds = [to]
    for (let node = to; node !== from;) {
      const predecessor = previous.get(node)
      if (!predecessor) throw new Error(`Invalid road path from ${from} to ${to}.`)
      nodeIds.push(predecessor)
      node = predecessor
    }
    const path = { nodeIds: nodeIds.reverse(), distanceKm }
    destinations.set(to, path)
    return path
  }
}

export function roadGraph(city: City): RoadGraph {
  let graph = graphs.get(city)
  if (!graph) {
    graph = new RoadGraph(city)
    graphs.set(city, graph)
  }
  return graph
}
