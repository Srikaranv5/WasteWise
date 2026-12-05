import type { City } from '../../domain/model'

interface Neighbor { id: string; distanceKm: number }
interface RoadPath { readonly nodeIds: readonly string[]; readonly distanceKm: number }
interface SearchResult { distances: Map<string, number>; previous: Map<string, string> }

const graphs = new WeakMap<City, RoadGraph>()
export const distanceTolerance = 1e-9

export function travelMinutes(distanceKm: number, speedKmh: number): number {
  if (distanceKm === 0) return 0
  return Math.max(1, Math.ceil(distanceKm * 60 / speedKmh - distanceTolerance))
}

export class RoadGraph {
  private readonly adjacency = new Map<string, Map<string, Neighbor>>()
  private readonly searches = new Map<string, SearchResult>()
  private readonly paths = new Map<string, Map<string, RoadPath>>()

  constructor(city: City) {
    for (const node of city.nodes) {
      if (this.adjacency.has(node.id)) throw new Error(`Duplicate road node ${node.id}.`)
      this.adjacency.set(node.id, new Map())
    }
    if (!this.adjacency.has(city.depotNodeId)) throw new Error('Depot must reference a road node.')
    for (const edge of city.edges) {
      const from = this.adjacency.get(edge.from)
      const to = this.adjacency.get(edge.to)
      if (!from || !to || edge.from === edge.to || !Number.isFinite(edge.distanceKm) || edge.distanceKm <= 0) {
        throw new Error(`Invalid road edge ${edge.from} to ${edge.to}.`)
      }
      if (from.has(edge.to)) throw new Error(`Duplicate road edge ${edge.from} to ${edge.to}.`)
      from.set(edge.to, { id: edge.to, distanceKm: edge.distanceKm })
      to.set(edge.from, { id: edge.from, distanceKm: edge.distanceKm })
    }
  }

  edgeDistance(from: string, to: string): number {
    const edge = this.adjacency.get(from)?.get(to)
    if (!edge) throw new Error(`Missing road segment ${from} to ${to}.`)
    return edge.distanceKm
  }

  private search(source: string): SearchResult {
    const cached = this.searches.get(source)
    if (cached) return cached
    if (!this.adjacency.has(source)) throw new Error(`Unknown road node ${source}.`)
    const distances = new Map([[source, 0]])
    const previous = new Map<string, string>()
    const unvisited = new Set([...this.adjacency.keys()].sort())
    while (unvisited.size > 0) {
      let nearest: string | undefined
      let nearestDistance = Infinity
      for (const id of unvisited) {
        const distance = distances.get(id)
        if (distance !== undefined && distance < nearestDistance) {
          nearest = id
          nearestDistance = distance
        }
      }
      if (nearest === undefined) break
      unvisited.delete(nearest)
      for (const next of this.adjacency.get(nearest)?.values() ?? []) {
        const alternative = nearestDistance + next.distanceKm
        if (unvisited.has(next.id) && alternative + distanceTolerance < (distances.get(next.id) ?? Infinity)) {
          distances.set(next.id, alternative)
          previous.set(next.id, nearest)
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
    if (from > to) {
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
