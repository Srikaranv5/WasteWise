import { describe, expect, it } from 'vitest'
import { DEFAULT_CITY_SEED, DEFAULT_SCENARIO, FESTIVAL } from '../../domain/config'
import type { ComparisonResult } from '../../domain/model'
import { createCity, createDemandTape, runComparison } from '../../engine'
import { COMPARISON_METRICS, comparisonCsv, comparisonFileName } from './comparisonMetrics'

const city = createCity(DEFAULT_CITY_SEED)
const config = { ...DEFAULT_SCENARIO, name: FESTIVAL.name, events: [FESTIVAL], durationDays: 1 }
const result = runComparison(city, config, createDemandTape(city, config))

function rows(csv: string) {
  return csv.slice(1).trimEnd().split('\r\n').map((line) => line.split(','))
}

describe('comparison export', () => {
  it('writes labelled simulated metadata and one row per displayed metric', () => {
    const csv = comparisonCsv(result)
    expect(csv.charCodeAt(0) === 0xfeff).toBe(true)
    const table = rows(csv)
    expect(table[0]).toEqual(['WasteWise strategy comparison', 'Simulated results'])
    expect(table[1]).toEqual(['Scenario', 'Harbor Festival'])
    expect(table[2]).toEqual(['Duration (simulated days)', '1'])
    expect(table[3]).toEqual(['Demand seed', String(config.demandSeed)])
    expect(table[6]).toEqual(['Metric', 'Unit', 'Traditional fixed schedule', 'WasteWise adaptive', 'Adaptive change (%)'])
    const body = table.slice(7)
    expect(body.map((row) => row[0])).toEqual(COMPARISON_METRICS.map((metric) => metric.label))
    const distance = body[0]
    expect(Number(distance[2])).toBeCloseTo(result.traditional.distanceKm, 2)
    expect(Number(distance[3])).toBeCloseTo(result.adaptive.distanceKm, 2)
    // Same sign as the page: negative when adaptive is lower.
    const reduction = result.differences.distanceKm ?? 0
    expect(Number(distance[4])).toBeCloseTo(-reduction, 1)
  })

  it('reports a zero baseline as N/A and quotes fields that contain separators', () => {
    const zero: ComparisonResult = {
      ...result,
      config: { ...result.config, name: 'Festival, "late" shift' },
      differences: { ...result.differences, overflowL: null, stops: 0 },
    }
    const csv = comparisonCsv(zero)
    expect(csv).toContain('Scenario,"Festival, ""late"" shift"\r\n')
    expect(csv).toMatch(/\r\nOverflow volume,L,[^,]+,[^,]+,N\/A\r\n/)
    expect(csv).toMatch(/\r\nCollection stops,count,[^,]+,[^,]+,0\r\n/)
    expect(comparisonFileName(zero)).toBe('wastewise-comparison-festival-late-shift-1d-seed71037.csv')
    expect(comparisonFileName(result)).toBe('wastewise-comparison-harbor-festival-1d-seed71037.csv')
  })
})
