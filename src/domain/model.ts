import type { BinMetadata, CityDatasetMetadata, CollectionCalendar, CollectionSchedule, GeographicArea, PolygonRings } from './datasets'

export interface Point { readonly x: number; readonly y: number }
export interface RoadNode { readonly id: string; readonly position: Point }
export interface RoadEdge {
  readonly from: string
  readonly to: string
  readonly distanceKm: number
  readonly directed?: boolean
  readonly geometry?: readonly Point[]
  readonly sourceId?: string
  readonly name?: string
  readonly roadClass?: string
}
export type DistrictKind = 'residential' | 'commercial' | 'downtown' | 'industrial' | 'recreational'
export type WasteCategory = 'general' | 'recycling' | 'organic'
export type Policy = 'traditional' | 'adaptive'
export type Priority = 'normal' | 'watch' | 'high' | 'critical'

export interface District {
  readonly id: DistrictKind
  readonly name: string
  readonly color: string
  readonly center: Point
  readonly boundary: readonly Point[]
}
export interface Building {
  readonly id: string
  readonly districtId: DistrictKind
  readonly position: Point
  readonly widthKm: number
  readonly depthKm: number
  readonly heightKm: number
  readonly footprint?: PolygonRings
  readonly heightProvenance?: 'documented' | 'estimated'
  readonly sourceId?: string
}
export interface BinSpec {
  readonly id: string
  readonly districtId: DistrictKind
  readonly nodeId: string
  readonly position: Point
  readonly category: WasteCategory
  readonly capacityL: number
  readonly baseRateLPerHour: number
  readonly metadata?: BinMetadata
}
export interface City {
  readonly id: string
  readonly seed: number
  readonly name: string
  readonly nodes: readonly RoadNode[]
  readonly edges: readonly RoadEdge[]
  readonly districts: readonly District[]
  readonly bins: readonly BinSpec[]
  readonly buildings: readonly Building[]
  readonly trees: readonly Point[]
  readonly depotNodeId: string
  readonly bounds: { readonly min: Point; readonly max: Point }
  readonly metadata?: CityDatasetMetadata
  readonly areas?: readonly GeographicArea[]
  readonly residentialCalendars?: readonly CollectionCalendar[]
}
/** A city loaded from a validated geographic dataset. The application runs only on these; engine tests may use plain cities. */
export type GeographicCity = City & { readonly metadata: CityDatasetMetadata }
export interface BinState {
  readonly binId: string
  readonly fillL: number
  readonly observedRateLPerHour: number | null
  readonly lastCollectionMinute: number | null
}
export interface TruckSpec {
  readonly id: string
  readonly capacityL: number
  readonly speedKmh: number
  readonly serviceMinutes: number
  readonly maxRouteMinutes: number
}
export interface TruckState {
  readonly truckId: string
  readonly routeId: string | null
  readonly nodeId: string
  readonly loadL: number
  readonly status: 'idle' | 'travel' | 'service'
}
export interface Forecast {
  readonly binId: string
  readonly rateLPerHour: number
  readonly etaFullHours: number | null
  readonly predictedFillFraction: number
  readonly priority: Priority
  readonly eligible: boolean
  readonly reasons: readonly string[]
}
export interface RouteStop {
  readonly binId: string
  readonly nodeId: string
  readonly plannedPickupL: number
  readonly arrivalMinute: number
  readonly serviceMinutes: number
}
export interface TruckRoute {
  readonly truckId: string
  readonly stops: readonly RouteStop[]
  readonly pathNodeIds: readonly string[]
  readonly distanceKm: number
  readonly durationMinutes: number
  readonly plannedLoadL: number
  readonly reservedLoadL: number
}
export interface RoutePlan {
  readonly id: string
  readonly policy: Policy
  readonly dispatchMinute: number
  readonly routes: readonly TruckRoute[]
  readonly unassignedBinIds: readonly string[]
  readonly unassignedReasons: Readonly<Record<string, string>>
  readonly requiredBinIds?: readonly string[]
  readonly unassignedUrgentBinIds?: readonly string[]
  /** Set on a daytime response run, which serves only bins forecast to overflow before the next scheduled shift. */
  readonly kind?: 'response'
}
export interface PlaybackSegment {
  readonly type: 'travel' | 'service'
  readonly startMinute: number
  readonly endMinute: number
  readonly fromNodeId: string
  readonly toNodeId: string
  readonly geometry?: readonly Point[]
}
export interface RouteTimeline {
  readonly id: string
  readonly planId: string
  readonly route: TruckRoute
  readonly startMinute: number
  readonly endMinute: number
  readonly segments: readonly PlaybackSegment[]
}
export interface DemandEvent {
  readonly id: string
  readonly name: string
  readonly districtId: DistrictKind
  readonly startMinute: number
  readonly endMinute: number
  readonly multiplier: number
}
export interface OperatingAssumptions {
  readonly fuelLPerKm: number
  readonly emissionsKgPerL: number
  readonly fuelPricePerL: number
  readonly laborCostPerHour: number
  readonly truckCapacityL: number
  readonly truckSpeedKmh: number
  readonly serviceMinutes: number
  readonly maxRouteMinutes: number
}
export interface DemandAssumptions {
  readonly binCapacityL: number
  readonly startingFillScale: number
  readonly rateScale: number
  readonly hourlyVariation: number
  readonly weekendMultiplier: number
}
export interface ScenarioConfig {
  readonly name: string
  readonly demandSeed: number
  readonly durationDays: number
  readonly dispatchMinuteOfDay: number
  readonly forecastHorizonHours: number
  readonly collectionThreshold: number
  readonly events: readonly DemandEvent[]
  readonly assumptions: OperatingAssumptions
  readonly collectionSchedule?: CollectionSchedule
  readonly demandAssumptions?: DemandAssumptions
}
export interface DemandHour {
  readonly minute: number
  readonly volumesL: readonly number[]
}
export interface DemandTape {
  readonly cityId: string
  readonly demandSeed: number
  readonly endMinute: number
  readonly hours: readonly DemandHour[]
}
export interface BinLedger {
  readonly initialL: number
  readonly generatedL: number
  readonly collectedL: number
  readonly overflowL: number
}
export interface RunTotals {
  readonly initialStoredL: number
  readonly generatedL: number
  readonly collectedL: number
  readonly overflowL: number
  readonly overflowBinHours: number
  readonly distanceKm: number
  readonly operatingMinutes: number
  readonly stops: number
  readonly missedService?: number
  readonly unassignedUrgent?: number
}
export interface SimulationSnapshot {
  readonly minute: number
  readonly bins: Readonly<Record<string, BinState>>
  readonly trucks: Readonly<Record<string, TruckState>>
  readonly totals: RunTotals
}
export type SimulationEvent =
  | { readonly type: 'demand'; readonly minute: number; readonly generatedL: number }
  | { readonly type: 'overflow'; readonly minute: number; readonly binId: string; readonly volumeL: number }
  | { readonly type: 'dispatch'; readonly minute: number; readonly planId: string; readonly truckCount: number }
  | { readonly type: 'travel'; readonly minute: number; readonly truckId: string; readonly nodeId: string; readonly distanceKm: number }
  | { readonly type: 'arrival'; readonly minute: number; readonly truckId: string; readonly binId: string }
  | { readonly type: 'collection'; readonly minute: number; readonly truckId: string; readonly binId: string; readonly collectedL: number }
  | { readonly type: 'service'; readonly minute: number; readonly truckId: string; readonly binId: string }
  | { readonly type: 'depot'; readonly minute: number; readonly truckId: string }
  | { readonly type: 'complete'; readonly minute: number; readonly truckId: string; readonly routeId: string }
  | { readonly type: 'missed-service'; readonly minute: number; readonly binId: string; readonly planId: string }
export interface SeriesPoint {
  readonly minute: number
  readonly averageFillFraction: number
  readonly metrics: SustainabilityMetrics
}
export interface SimulationRun {
  readonly city: City
  readonly config: ScenarioConfig
  readonly policy: Policy
  readonly snapshot: SimulationSnapshot
  readonly events: readonly SimulationEvent[]
  readonly binLedger: Readonly<Record<string, BinLedger>>
  readonly plans: readonly RoutePlan[]
  readonly timelines: readonly RouteTimeline[]
  readonly completedRouteIds: readonly string[]
  readonly series: readonly SeriesPoint[]
}
export interface SustainabilityMetrics {
  readonly distanceKm: number
  readonly fuelL: number
  readonly emissionsKg: number
  readonly operatingCost: number
  readonly operatingMinutes: number
  readonly collectedL: number
  readonly overflowL: number
  readonly overflowBinHours: number
  readonly stops: number
  readonly storedL: number
  readonly generatedL: number
  readonly missedService?: number
  readonly unassignedUrgent?: number
}
export interface ComparisonResult {
  readonly cityId: string
  readonly config: ScenarioConfig
  readonly durationMinutes: number
  readonly traditional: SustainabilityMetrics
  readonly adaptive: SustainabilityMetrics
  readonly differences: Readonly<{ [Metric in keyof SustainabilityMetrics]: number | null }>
  readonly traditionalSeries: readonly SeriesPoint[]
  readonly adaptiveSeries: readonly SeriesPoint[]
  readonly dataset?: Pick<CityDatasetMetadata, 'datasetId' | 'regionName' | 'importedAt' | 'datasetChecksum' | 'sources'>
}
