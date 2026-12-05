import { fillFraction } from '../../domain/geometry'
import type { BinSpec, City, Forecast, ScenarioConfig, SimulationSnapshot } from '../../domain/model'
import { minutesUntilCollection } from '../simulation/calendar'
import { announcedMultiplier, configuredRate } from '../world/demand'

const observationWeight = 0.28

export function observeRate(previous: number | null, fallback: number, observed: number, saturated: boolean): number {
  const prior = previous ?? fallback
  // Saturation censors the accepted volume. Its lower bound can raise, but cannot lower, the estimate.
  const observation = saturated ? Math.max(prior, observed) : observed
  return prior + observationWeight * (observation - prior)
}

function forecastWindow(config: ScenarioConfig, bin: BinSpec, minute: number, rate: number, remaining: number, horizonMinutes: number) {
  const futureEvents = config.events.filter((event) => event.districtId === bin.districtId && event.endMinute > minute)
  const horizon = minute + horizonMinutes
  const breakpoints = [...new Set([horizon, ...futureEvents.flatMap((event) => [event.startMinute, event.endMinute])])]
    .filter((point) => point > minute).sort((left, right) => left - right)
  let etaFullHours: number | null = remaining <= 0 ? 0 : null
  let added = 0
  let expectedAtHorizon = 0
  let cursor = minute
  for (const point of breakpoints) {
    const currentRate = rate * announcedMultiplier(config, bin.districtId, cursor)
    const volume = currentRate * (point - cursor) / 60
    if (etaFullHours === null && currentRate > 0 && remaining <= added + volume) {
      etaFullHours = (cursor - minute) / 60 + (remaining - added) / currentRate
    }
    added += volume
    if (point === horizon) expectedAtHorizon = added
    cursor = point
  }
  if (etaFullHours === null && rate > 0) etaFullHours = (cursor - minute) / 60 + (remaining - added) / rate
  return { etaFullHours, expectedAtHorizon, announcedEvent: futureEvents.some((event) => event.startMinute < horizon) }
}

export function forecastBins(snapshot: SimulationSnapshot, city: City, config: ScenarioConfig): Readonly<Record<string, Forecast>> {
  const horizonMinutes = config.forecastHorizonHours * 60
  return Object.fromEntries(city.bins.map((bin) => {
    const state = snapshot.bins[bin.id]
    const fill = state?.fillL ?? 0
    const fraction = fillFraction(fill, bin.capacityL)
    const rate = state?.observedRateLPerHour ?? configuredRate(config, bin)
    const forecast = forecastWindow(config, bin, snapshot.minute, rate, Math.max(0, bin.capacityL - fill), horizonMinutes)
    const { etaFullHours } = forecast
    const untilDispatch = minutesUntilCollection(city, config, snapshot.minute, bin.id)
    const beforeDispatch = etaFullHours !== null && untilDispatch !== null && etaFullHours * 60 <= untilDispatch
    const eligible = fraction >= config.collectionThreshold || beforeDispatch
    const priority = fraction >= 0.9 || (etaFullHours !== null && etaFullHours <= 4) ? 'critical'
      : eligible ? 'high' : fraction >= 0.5 ? 'watch' : 'normal'
    const reasons: string[] = []
    if (fraction >= 1) reasons.push('Bin is at capacity')
    else if (fraction >= config.collectionThreshold) reasons.push('Fill exceeds the collection threshold')
    if (beforeDispatch && fraction < 1) reasons.push('Forecast to fill before the next dispatch')
    if (forecast.announcedEvent) reasons.push('Forecast includes announced district demand')
    if (state?.observedRateLPerHour == null) reasons.push('Estimate uses the configured starting rate')
    if (reasons.length === 0) reasons.push('Current fill and forecast are below collection thresholds')
    return [bin.id, {
      binId: bin.id, rateLPerHour: rate * announcedMultiplier(config, bin.districtId, snapshot.minute),
      etaFullHours, predictedFillFraction: Math.min(1, fillFraction(fill + forecast.expectedAtHorizon, bin.capacityL)),
      priority, eligible, reasons,
    } satisfies Forecast]
  }))
}
