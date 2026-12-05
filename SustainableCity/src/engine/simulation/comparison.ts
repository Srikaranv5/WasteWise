import type { City, ComparisonResult, DemandTape, ScenarioConfig, SimulationRun, SustainabilityMetrics } from '../../domain/model'
import { computeMetrics, percentageImprovement, seriesPoint } from '../metrics/metrics'
import { advanceRun, createRun } from './run'
import { comparisonEndMinute } from './calendar'

function resultSeries(run: SimulationRun) {
  if (run.series.at(-1)?.minute === run.snapshot.minute) return run.series
  return [...run.series, seriesPoint(run)]
}

export function runComparison(city: City, config: ScenarioConfig, demandTape: DemandTape): ComparisonResult {
  const durationMinutes = comparisonEndMinute(city, config)
  const baselineRun = advanceRun(createRun(city, config, 'traditional'), durationMinutes, demandTape)
  const adaptiveRun = advanceRun(createRun(city, config, 'adaptive'), durationMinutes, demandTape)
  const traditional = computeMetrics(baselineRun, config.assumptions)
  const adaptive = computeMetrics(adaptiveRun, config.assumptions)
  const change = (key: keyof SustainabilityMetrics) => percentageImprovement(traditional[key] ?? 0, adaptive[key] ?? 0)
  const differences = {
    distanceKm: change('distanceKm'), fuelL: change('fuelL'), emissionsKg: change('emissionsKg'),
    operatingCost: change('operatingCost'), operatingMinutes: change('operatingMinutes'), collectedL: change('collectedL'),
    overflowL: change('overflowL'), overflowBinHours: change('overflowBinHours'), stops: change('stops'),
    storedL: change('storedL'), generatedL: change('generatedL'),
    ...(traditional.missedService !== undefined && { missedService: change('missedService'), unassignedUrgent: change('unassignedUrgent') }),
  }
  return {
    cityId: city.id, config, durationMinutes, traditional, adaptive, differences,
    traditionalSeries: resultSeries(baselineRun), adaptiveSeries: resultSeries(adaptiveRun),
    ...(city.metadata && { dataset: city.metadata }),
  }
}
