import { describe, expect, it } from 'vitest'
import { TORONTO_EVENT } from '../../domain/config'
import type { ComparisonResult } from '../../domain/model'
import { createDemandTape, runComparison } from '../../engine'
import { torontoCity as city, torontoScenario } from '../../test-fixtures/toronto'
import { COMPARISON_METRICS, comparisonCsv, comparisonFileName, comparisonMetrics } from './comparisonMetrics'

const config = { ...torontoScenario, name: TORONTO_EVENT.name, events: [TORONTO_EVENT], durationDays: 1 }
const result = runComparison(city, config, createDemandTape(city, config))

function rows(csv: string) {
  return csv.slice(1).trimEnd().split('\r\n').map((line) => line.split(','))
}

describe('comparison export', () => {
  it('writes labelled simulated metadata, data credits and one row per displayed metric', () => {
    const csv = comparisonCsv(result)
    expect(csv.charCodeAt(0) === 0xfeff).toBe(true)
    const table = rows(csv)
    expect(table[0]).toEqual(['WasteWise strategy comparison', 'Simulated results'])
    expect(table[1]).toEqual(['Scenario', TORONTO_EVENT.name])
    expect(table[2]).toEqual(['Duration (simulated days)', '1'])
    expect(table[3]).toEqual(['Demand seed', String(config.demandSeed)])
    expect(table[4]).toEqual(['City', city.id])
    expect(table[5]).toEqual(['Pilot area', city.metadata.regionName])
    expect(table.filter((row) => row[0] === 'Geographic source')).toHaveLength(city.metadata.sources.length)
    const header = table.findIndex((row) => row[0] === 'Metric')
    expect(table[header - 1]).toEqual([''])
    expect(table[header]).toEqual(['Metric', 'Unit', 'Traditional fixed schedule', 'WasteWise adaptive', 'Adaptive change (%)'])
    const body = table.slice(header + 1)
    expect(body.map((row) => row[0])).toEqual(comparisonMetrics(result).map((metric) => metric.label))
    expect(body.length).toBeGreaterThan(COMPARISON_METRICS.length)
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
      config: { ...result.config, name: 'Event, "late" shift' },
      differences: { ...result.differences, overflowL: null, stops: 0 },
    }
    const csv = comparisonCsv(zero)
    expect(csv).toContain('Scenario,"Event, ""late"" shift"\r\n')
    expect(csv).toMatch(/\r\nOverflow volume,L,[^,]+,[^,]+,N\/A\r\n/)
    expect(csv).toMatch(/\r\nCollection stops,count,[^,]+,[^,]+,0\r\n/)
    expect(comparisonFileName(zero)).toBe('wastewise-comparison-event-late-shift-1d-seed71037.csv')
    expect(comparisonFileName(result)).toBe('wastewise-comparison-riverside-demand-event-1d-seed71037.csv')
  })
})
