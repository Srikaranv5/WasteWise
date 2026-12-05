import type { OperatingAssumptions } from './model'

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
