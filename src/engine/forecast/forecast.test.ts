import { describe, expect, it } from 'vitest'
import { DEFAULT_SCENARIO } from '../../domain/config'
import type { City, SimulationSnapshot } from '../../domain/model'
import { tinyCity } from '../../test-fixtures/tinyCity'
import { forecastBins, observeRate } from './forecast'

function snapshot(fillL: number, observedRateLPerHour: number | null = null): SimulationSnapshot {
  return {
    minute: 480, bins: { 'BIN-001': { binId: 'BIN-001', fillL, observedRateLPerHour, lastCollectionMinute: null } },
    trucks: {}, totals: { initialStoredL: fillL, generatedL: 0, collectedL: 0, overflowL: 0, overflowBinHours: 0,
      distanceKm: 0, operatingMinutes: 0, stops: 0 },
  }
}

describe('historical fill forecasting', () => {
  it('applies the EMA and handles saturation as a lower bound', () => {
    expect(observeRate(null, 10, 20, false)).toBeCloseTo(12.8)
    expect(observeRate(12.8, 10, 0, true)).toBe(12.8)
    expect(observeRate(12.8, 10, 25, true)).toBeGreaterThan(12.8)
    expect(observeRate(12.8, 10, 0, false)).toBeLessThan(12.8)
  })

  it('reports full and zero-generation bins without invalid numbers', () => {
    const full = forecastBins(snapshot(100, 0), tinyCity, DEFAULT_SCENARIO)['BIN-001']
    expect(full).toMatchObject({ etaFullHours: 0, priority: 'critical', eligible: true, predictedFillFraction: 1 })
    const idle = forecastBins(snapshot(0, 0), tinyCity, DEFAULT_SCENARIO)['BIN-001']
    expect(idle).toMatchObject({ etaFullHours: null, eligible: false, predictedFillFraction: 0 })
    expect(JSON.parse(JSON.stringify(idle))).toEqual(idle)
  })

  it('uses the current observed rate and flags filling before dispatch', () => {
    const forecast = forecastBins(snapshot(40, 5), tinyCity, DEFAULT_SCENARIO)['BIN-001']
    expect(forecast).toMatchObject({ etaFullHours: 12, priority: 'high', eligible: true })
    expect(forecast.reasons).toContain('Forecast to fill before the next dispatch')
    expect(forecastBins(snapshot(80, 0), tinyCity, DEFAULT_SCENARIO)['BIN-001'].eligible).toBe(true)
  })

  it('uses announced event duration and does not need the hidden demand tape', () => {
    const city: City = { ...tinyCity, bins: tinyCity.bins.map((bin) => ({ ...bin, baseRateLPerHour: 2 })) }
    const base = forecastBins(snapshot(40), city, DEFAULT_SCENARIO)['BIN-001']
    const withEvent = forecastBins(snapshot(40), city, {
      ...DEFAULT_SCENARIO, events: [{ id: 'rush', name: 'Rush', districtId: 'residential', startMinute: 600, endMinute: 720, multiplier: 3 }],
    })['BIN-001']
    expect(base.etaFullHours).toBe(30)
    expect(withEvent.etaFullHours).toBe(26)
    expect(withEvent.predictedFillFraction).toBeGreaterThan(base.predictedFillFraction)
  })
})
