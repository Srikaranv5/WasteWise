import type { DemandEvent, OperatingAssumptions, ScenarioConfig, TruckSpec, WasteCategory } from './model'

export const DEFAULT_CITY_SEED = 47031
export const DAY_MINUTES = 1_440
export const DEFAULT_ASSUMPTIONS: OperatingAssumptions = {
  fuelLPerKm: 0.42, emissionsKgPerL: 2.68, fuelPricePerL: 1.58, laborCostPerHour: 42,
  truckCapacityL: 12_000, truckSpeedKmh: 25, serviceMinutes: 3, maxRouteMinutes: 480,
}
export const DEFAULT_SCENARIO: ScenarioConfig = {
  name: 'Standard operations', demandSeed: 71037, durationDays: 7, dispatchMinuteOfDay: 480,
  forecastHorizonHours: 24, collectionThreshold: 0.75, events: [], assumptions: DEFAULT_ASSUMPTIONS,
}
export const FESTIVAL: DemandEvent = {
  id: 'harbor-festival', name: 'Harbor Festival', districtId: 'recreational',
  startMinute: 360, endMinute: 1_560, multiplier: 2.8,
}
export const CATEGORY_LABELS: Record<WasteCategory, string> = {
  general: 'General waste', recycling: 'Recycling', organic: 'Organic waste',
}
export const TRUCK_COLORS = ['#4eddb3', '#60a5fa', '#fbbf68'] as const
export const TRUCK_IDS = ['TRK-01', 'TRK-02', 'TRK-03'] as const

export function fleet(assumptions: OperatingAssumptions): readonly TruckSpec[] {
  return TRUCK_IDS.map((id) => ({
    id, capacityL: assumptions.truckCapacityL, speedKmh: assumptions.truckSpeedKmh,
    serviceMinutes: assumptions.serviceMinutes, maxRouteMinutes: assumptions.maxRouteMinutes,
  }))
}
