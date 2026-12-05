import { TRUCK_COLORS, TRUCK_IDS } from '../../domain/config'
import { fillColor, fillFraction, lerpPoint } from '../../domain/geometry'
import type { BinSpec, City, PlaybackSegment, Point, RoadNode, RouteTimeline, SimulationRun } from '../../domain/model'
import type { CityFilters, CityWorkspaceProps } from '../../domain/views'

export interface BinMarker {
  readonly spec: BinSpec
  readonly fraction: number
  readonly color: string
}

export interface RouteOverlay {
  readonly truckId: string
  readonly points: readonly Point[]
  readonly color: string
  readonly emphasized: boolean
}

export interface TruckPosition extends Point {
  readonly bearing: number
  readonly service: boolean
}

export interface TruckMarker {
  readonly id: string
  readonly color: string
  readonly timeline: RouteTimeline | null
  readonly parked: Point
  readonly selected: boolean
}

export interface MapSceneProps {
  readonly city: City
  readonly nodes: ReadonlyMap<string, RoadNode>
  readonly markers: readonly BinMarker[]
  readonly selectedBinId: string | null
  readonly onSelectBin: CityWorkspaceProps['selectBin']
  readonly onSelectTruck: CityWorkspaceProps['selectTruck']
  readonly routes: readonly RouteOverlay[]
  readonly trucks: readonly TruckMarker[]
  readonly resetCount: number
  readonly reducedMotion: boolean
  readonly animated: boolean
  readonly readClock: () => number
}

export function getBinMarkers(city: City, run: SimulationRun, filters: CityFilters): readonly BinMarker[] {
  const query = filters.search.trim().toLowerCase()
  return city.bins.flatMap((spec) => {
    const fill = fillFraction(run.snapshot.bins[spec.id]?.fillL ?? 0, spec.capacityL)
    const tier = fill >= 0.9 ? 'critical' : fill >= 0.75 ? 'high' : fill >= 0.5 ? 'watch' : 'low'
    if (
      (query && !spec.id.toLowerCase().includes(query)) ||
      (filters.district !== 'all' && spec.districtId !== filters.district) ||
      (filters.category !== 'all' && spec.category !== filters.category) ||
      (filters.fill !== 'all' && tier !== filters.fill)
    ) return []
    return [{ spec, fraction: fill, color: fillColor(fill) }]
  })
}

export function truckColor(id: string): string {
  return TRUCK_COLORS[TRUCK_IDS.findIndex((item) => item === id)] ?? TRUCK_COLORS[0]
}

export function nodePoints(ids: readonly string[], nodes: ReadonlyMap<string, RoadNode>): readonly Point[] {
  const points: Point[] = []
  for (const id of ids) {
    const point = nodes.get(id)?.position
    if (!point) return []
    points.push(point)
  }
  return points
}

function previousTravel(segments: readonly PlaybackSegment[], before: number): PlaybackSegment | undefined {
  for (let index = before - 1; index >= 0; index--) {
    if (segments[index].type === 'travel') return segments[index]
  }
}

export function truckPosition(
  truck: TruckMarker, minute: number, nodes: ReadonlyMap<string, RoadNode>,
): TruckPosition {
  const parked = { ...truck.parked, bearing: 0, service: false }
  const { timeline } = truck
  if (!timeline || timeline.segments.length === 0) return parked
  const { segments } = timeline
  const moment = Math.max(timeline.startMinute, Math.min(timeline.endMinute, minute))
  // Find the first segment that has not ended. The final segment supplies the depot pose at arrival.
  let start = 0
  let end = segments.length - 1
  while (start < end) {
    const candidate = Math.floor((start + end) / 2)
    if (segments[candidate].endMinute <= moment) start = candidate + 1
    else end = candidate
  }
  const segment = segments[start]
  const from = nodes.get(segment.fromNodeId)?.position
  const to = nodes.get(segment.toNodeId)?.position
  if (!from || !to) return parked
  const span = segment.endMinute - segment.startMinute
  const ratio = span > 0 ? Math.max(0, Math.min(1, (moment - segment.startMinute) / span)) : 1
  const service = segment.type === 'service'
  const approach = service
    ? previousTravel(segments, start)
    : segment
  const approachFrom = approach && nodes.get(approach.fromNodeId)?.position
  const approachTo = approach && nodes.get(approach.toNodeId)?.position
  const bearing = approachFrom && approachTo
    ? Math.atan2(approachTo.y - approachFrom.y, approachTo.x - approachFrom.x)
    : 0
  return { ...lerpPoint(from, to, ratio), bearing, service }
}

export function liveTimeline(run: SimulationRun, truckId: string, visualLatencyMinutes: number): RouteTimeline | null {
  const routeId = run.snapshot.trucks[truckId]?.routeId
  for (let index = run.timelines.length - 1; index >= 0; index--) {
    const timeline = run.timelines[index]
    if (timeline.route.truckId !== truckId) continue
    if (timeline.id === routeId || timeline.endMinute >= run.snapshot.minute - visualLatencyMinutes) return timeline
    break
  }
  return null
}

export function formatCityTime(minute: number): string {
  const whole = Math.max(0, Math.floor(minute))
  const day = Math.floor(whole / 1_440) + 1
  const hour = String(Math.floor(whole / 60) % 24).padStart(2, '0')
  const min = String(whole % 60).padStart(2, '0')
  return `Day ${day}, ${hour}:${min}`
}
