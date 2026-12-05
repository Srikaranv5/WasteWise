import type {
  ComparisonResult, GeographicCity, DemandAssumptions, Forecast, OperatingAssumptions, Policy, RoutePlan, RouteTimeline,
  ScenarioConfig, SimulationRun, SustainabilityMetrics, WasteCategory, DistrictKind, Priority,
} from './model'
import type { LocationProvenance, ServiceProfile } from './datasets'

export type Page = 'overview' | 'twin' | 'routes' | 'comparison' | 'settings'
export type CityMode = '2d' | '3d'
export type FillFilter = 'all' | 'low' | 'watch' | 'high' | 'critical'
export interface CityFilters {
  readonly search: string
  readonly district: DistrictKind | 'all'
  readonly category: WasteCategory | 'all'
  readonly fill: FillFilter
  readonly priority?: Priority | 'all'
  readonly provenance?: LocationProvenance | 'all'
  readonly receptacle?: string
  readonly frequency?: string
  readonly serviceProfile?: ServiceProfile | 'all'
  readonly serviceArea?: string
}

export const EMPTY_CITY_FILTERS: CityFilters = {
  search: '', district: 'all', category: 'all', fill: 'all', priority: 'all',
  provenance: 'all', receptacle: 'all', frequency: 'all', serviceProfile: 'all', serviceArea: 'all',
}
export interface ReplayState {
  readonly timelineId: string
  readonly playing: boolean
  readonly minute: number
  readonly speed: number
}
export interface ViewData {
  readonly city: GeographicCity
  readonly run: SimulationRun
  readonly forecasts: Readonly<Record<string, Forecast>>
  readonly metrics: SustainabilityMetrics
}
export interface CityWorkspaceProps extends ViewData {
  readonly mode: CityMode
  readonly setMode: (mode: CityMode) => void
  readonly filters: CityFilters
  readonly updateFilters: (filters: Partial<CityFilters>) => void
  readonly selectedBinId: string | null
  readonly selectBin: (binId: string | null) => void
  readonly selectedTruckId: string | null
  readonly selectTruck: (truckId: string | null) => void
  readonly plan: RoutePlan | null
  readonly replay: ReplayState | null
  readonly startReplay: (timeline: RouteTimeline) => void
  readonly updateReplay: (updates: Partial<Omit<ReplayState, 'timelineId'>>) => void
  readonly clearReplay: () => void
  readonly livePlaying: boolean
  readonly liveSpeed: number
}
export interface OverviewProps extends ViewData {
  readonly comparison: ComparisonResult | null
  readonly onInspectBin: (binId: string) => void
  readonly onNavigate: (page: Page) => void
}
export interface RoutesProps extends ViewData {
  readonly policy: Policy
  readonly setPolicy: (policy: Policy) => void
  readonly plan: RoutePlan | null
  readonly previewRoutes: () => void
  readonly selectedTruckId: string | null
  readonly selectTruck: (truckId: string | null) => void
  readonly onInspectBin: (binId: string) => void
  readonly onOpenMap: () => void
  readonly startReplay: (timeline: RouteTimeline) => void
}
export interface ComparisonProps {
  readonly city: GeographicCity
  readonly config: ScenarioConfig
  readonly configure: (config: ScenarioConfig) => void
  readonly result: ComparisonResult | null
  readonly running: boolean
  readonly runComparison: () => void
}
export interface SettingsProps {
  readonly city: GeographicCity
  readonly dispatchMinuteOfDay: number
  readonly updateDispatchMinute: (minute: number) => void
  readonly demandAssumptions: DemandAssumptions
  readonly updateDemandAssumptions: (values: DemandAssumptions) => void
  readonly assumptions: OperatingAssumptions
  readonly updateAssumptions: (values: OperatingAssumptions) => void
  readonly error: string | null
}
