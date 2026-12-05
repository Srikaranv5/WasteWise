import type { OperatingAssumptions, SeriesPoint, SimulationRun, SimulationSnapshot, SustainabilityMetrics } from '../../domain/model'

export function calculateMetrics(snapshot: SimulationSnapshot, assumptions: OperatingAssumptions): SustainabilityMetrics {
  const { distanceKm, operatingMinutes, collectedL, overflowL, overflowBinHours, stops, generatedL } = snapshot.totals
  const fuelL = distanceKm * assumptions.fuelLPerKm
  return {
    distanceKm, operatingMinutes, collectedL, overflowL, overflowBinHours, stops, generatedL, fuelL,
    emissionsKg: fuelL * assumptions.emissionsKgPerL,
    operatingCost: fuelL * assumptions.fuelPricePerL + operatingMinutes / 60 * assumptions.laborCostPerHour,
    storedL: Object.values(snapshot.bins).reduce((stored, bin) => stored + bin.fillL, 0),
    ...(snapshot.totals.missedService !== undefined && { missedService: snapshot.totals.missedService }),
    ...(snapshot.totals.unassignedUrgent !== undefined && { unassignedUrgent: snapshot.totals.unassignedUrgent }),
  }
}

export function computeMetrics(run: SimulationRun, assumptions: OperatingAssumptions): SustainabilityMetrics {
  return calculateMetrics(run.snapshot, assumptions)
}

export function seriesPoint(run: Pick<SimulationRun, 'city' | 'config' | 'snapshot'>): SeriesPoint {
  const { snapshot, city, config } = run
  const totalFillFraction = city.bins.reduce((fill, bin) => fill + snapshot.bins[bin.id].fillL / bin.capacityL, 0)
  return {
    minute: snapshot.minute, averageFillFraction: city.bins.length ? totalFillFraction / city.bins.length : 0,
    metrics: calculateMetrics(snapshot, config.assumptions),
  }
}

export function percentageImprovement(baseline: number, adaptive: number): number | null {
  return baseline === 0 ? null : (baseline - adaptive) / baseline * 100
}
