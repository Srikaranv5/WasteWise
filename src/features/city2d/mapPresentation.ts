import type { CameraMode, GraphicsReport, Preset } from '../city3d/graphics'
import { TRUCK_COLORS, TRUCK_IDS } from '../../domain/config'
import { fillColor, fillFraction, lerpPoint } from '../../domain/geometry'
import type { BinSpec, City, Forecast, GeographicCity, PlaybackSegment, Point, RoadEdge, RoadNode, RouteTimeline, SimulationRun } from '../../domain/model'
import type { CityFilters, CityWorkspaceProps } from '../../domain/views'
import { roadGraph } from '../../engine/routing/roads'

export const GEOGRAPHIC_LAYERS = {
  roads: 'Road network', buildings: 'Buildings', bins: 'Waste receptacles',
  frequency: 'Collection frequency', serviceAreas: 'Litter service areas', residential: 'Residential areas (context)',
  forecast: 'Forecast risk', planned: 'Planned routes', completed: 'Completed routes',
} as const
export type MapLayers = Record<keyof typeof GEOGRAPHIC_LAYERS, boolean>
export const DEFAULT_MAP_LAYERS: MapLayers = {
  roads: true, buildings: true, bins: true, frequency: false, serviceAreas: false, residential: false,
  forecast: false, planned: true, completed: true,
}

export interface BinMarker {
  readonly spec: BinSpec
  readonly fraction: number
  readonly color: string
  readonly priority?: Forecast['priority']
}

export interface RouteOverlay {
  readonly truckId: string
  readonly points: readonly Point[]
  readonly color: string
  readonly emphasized: boolean
  readonly kind?: 'planned' | 'completed'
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
  readonly city: GeographicCity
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
  readonly layers: MapLayers
  readonly topDown: boolean
  readonly living: {
    stagePreview:boolean; fillAt:(id:string,minute:number)=>number; quality:Preset; count:number; trafficPlaying:boolean; resetKey:object; cameraMode:CameraMode
    onExplore:()=>void; report:(report:GraphicsReport)=>void; status:boolean
  }
}

const forecastColors = { normal: '#40d8a0', watch: '#facc63', high: '#fb923c', critical: '#f87171' }

export function getBinMarkers(city: City, run: SimulationRun, filters: CityFilters,
  forecasts?: Readonly<Record<string, Forecast>>): readonly BinMarker[] {
  const query = filters.search.trim().toLowerCase()
  return city.bins.flatMap((spec) => {
    const fill = fillFraction(run.snapshot.bins[spec.id]?.fillL ?? 0, spec.capacityL)
    const tier = fill >= 0.9 ? 'critical' : fill >= 0.75 ? 'high' : fill >= 0.5 ? 'watch' : 'low'
    const details = spec.metadata
    const priority = forecasts?.[spec.id]?.priority
    const frequency = details?.collectionFrequency?.daysPerWeek
    if (
      (query && ![spec.id, details?.sourceRecordId, details?.street].some((field) => field?.toLowerCase().includes(query))) ||
      (filters.district !== 'all' && spec.districtId !== filters.district) ||
      (filters.category !== 'all' && spec.category !== filters.category) ||
      (filters.fill !== 'all' && tier !== filters.fill) ||
      (filters.priority && filters.priority !== 'all' && filters.priority !== priority) ||
      (filters.provenance && filters.provenance !== 'all' && filters.provenance !== details?.provenance) ||
      (filters.receptacle && filters.receptacle !== 'all' && filters.receptacle !== details?.receptacleType) ||
      (filters.frequency && filters.frequency !== 'all' && filters.frequency !== (frequency === undefined ? 'modeled' : String(frequency))) ||
      (filters.serviceProfile && filters.serviceProfile !== 'all' && filters.serviceProfile !== details?.serviceProfile) ||
      (filters.serviceArea && filters.serviceArea !== 'all' && filters.serviceArea !== details?.serviceAreaId)
    ) return []
    return [{ spec, fraction: fill, color: fillColor(fill), ...(priority && { priority }) }]
  })
}

export function markerDisplayColor(marker: BinMarker, layers: MapLayers): string {
  if (layers.forecast && marker.priority) return forecastColors[marker.priority]
  if (layers.frequency) {
    const days = marker.spec.metadata?.collectionFrequency?.daysPerWeek
    return days === undefined ? '#9ca9b9' : days >= 7 ? '#6bd7f6' : days >= 5 ? '#aa99f2' : '#efb86a'
  }
  return marker.color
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

export function roadPoints(edge: RoadEdge, nodes: ReadonlyMap<string, RoadNode>): readonly Point[] {
  return edge.geometry ?? nodePoints([edge.from, edge.to], nodes)
}

export function routePoints(city: City, ids: readonly string[], nodes: ReadonlyMap<string, RoadNode>): readonly Point[] {
  if (!city.metadata || ids.length < 2) return nodePoints(ids, nodes)
  const graph = roadGraph(city)
  const points = [...graph.edgeGeometry(ids[0], ids[1])]
  for (let index = 2; index < ids.length; index += 1) {
    points.push(...graph.edgeGeometry(ids[index - 1], ids[index]).slice(1))
  }
  return points
}

const lengths = new WeakMap<readonly Point[], readonly number[]>()

function polylinePose(points: readonly Point[], progress: number) {
  let lengthsTo = lengths.get(points)
  if (!lengthsTo) {
    const cumulative = [0]
    for (let index = 1; index < points.length; index += 1) {
      const from = points[index - 1]
      const to = points[index]
      cumulative.push(cumulative[index - 1] + Math.hypot(to.x - from.x, to.y - from.y))
    }
    lengthsTo = cumulative
    lengths.set(points, cumulative)
  }
  const distance = progress * lengthsTo.at(-1)!
  let end = 1
  while (end < lengthsTo.length - 1 && distance > lengthsTo[end]) end += 1
  const from = points[end - 1]
  const to = points[end]
  const span = lengthsTo[end] - lengthsTo[end - 1]
  return { ...lerpPoint(from, to, span ? (distance - lengthsTo[end - 1]) / span : 0),
    bearing: Math.atan2(to.y - from.y, to.x - from.x) }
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
  if (approach?.geometry && approach.geometry.length >= 2) {
    const pose = polylinePose(approach.geometry, service ? 1 : ratio)
    return { ...pose, ...(service && from), service }
  }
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
