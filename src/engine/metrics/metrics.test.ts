import { describe, expect, it } from 'vitest'
import { DEFAULT_SCENARIO } from '../../domain/config'
import { tinyCity } from '../../test-fixtures/tinyCity'
import { createRun } from '../simulation/run'
import { computeMetrics, percentageImprovement } from './metrics'

describe('sustainability and cost metrics', () => {
  it('reconciles completed travel, labor time, fuel price, and tailpipe factor', () => {
    const run = createRun(tinyCity, DEFAULT_SCENARIO, 'adaptive')
    const totals = { ...run.snapshot.totals, distanceKm: 100, operatingMinutes: 150 }
    const result = computeMetrics({ ...run, snapshot: { ...run.snapshot, totals } }, {
      ...DEFAULT_SCENARIO.assumptions, fuelLPerKm: 0.5, fuelPricePerL: 1.20, laborCostPerHour: 40, emissionsKgPerL: 2.7,
    })
    expect(result.fuelL).toBe(50)
    expect(result.emissionsKg).toBe(135)
    expect(result.operatingCost).toBe(160)
    expect(result.storedL).toBe(run.binLedger['BIN-001'].initialL)
  })

  it('exports a signed percentage change or null for zero baseline', () => {
    expect(percentageImprovement(0, 0)).toBeNull()
    expect(percentageImprovement(0, 12)).toBeNull()
    expect(percentageImprovement(20, 15)).toBe(25)
    expect(percentageImprovement(20, 20)).toBe(0)
    expect(percentageImprovement(20, 25)).toBe(-25)
  })
})
