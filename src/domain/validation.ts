import type { DemandAssumptions, OperatingAssumptions } from './model'

export const DEMAND_RANGES: Record<keyof DemandAssumptions, readonly [number, number]> = {
  binCapacityL: [20, 1000], startingFillScale: [0, 2], rateScale: [0.1, 5],
  hourlyVariation: [0, 1], weekendMultiplier: [0.1, 5],
}

export function validDemandAssumptions(value: unknown): value is DemandAssumptions {
  return typeof value === 'object' && value !== null && Object.entries(DEMAND_RANGES).every(([key, [min, max]]) => {
    const field: unknown = Reflect.get(value, key)
    return typeof field === 'number' && Number.isFinite(field) && field >= min && field <= max
  })
}

export const ASSUMPTION_RANGES = {
  fuelLPerKm: [0, 5], emissionsKgPerL: [0, 10], fuelPricePerL: [0, 20],
  laborCostPerHour: [0, 500], truckCapacityL: [100, 60_000], truckSpeedKmh: [5, 100],
  serviceMinutes: [1, 30], maxRouteMinutes: [30, 720],
} as const satisfies Record<keyof OperatingAssumptions, readonly [number, number]>

export const WHOLE_NUMBER_ASSUMPTIONS: readonly (keyof OperatingAssumptions)[] = ['serviceMinutes', 'maxRouteMinutes']

export function validAssumptionValue(field: keyof OperatingAssumptions, value: unknown): value is number {
  const [minimum, maximum] = ASSUMPTION_RANGES[field]
  return typeof value === 'number' && Number.isFinite(value) && value >= minimum && value <= maximum
    && (!WHOLE_NUMBER_ASSUMPTIONS.includes(field) || Number.isInteger(value))
}

export function validAssumptions(input: unknown): input is OperatingAssumptions {
  if (typeof input !== 'object' || input === null) return false
  return (Object.keys(ASSUMPTION_RANGES) as (keyof OperatingAssumptions)[])
    .every((field) => validAssumptionValue(field, Reflect.get(input, field)))
}
