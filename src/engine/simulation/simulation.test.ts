import { describe, expect, it } from 'vitest'
import { DAY_MINUTES, DEFAULT_SCENARIO, TORONTO_EVENT } from '../../domain/config'
import type { City, DemandTape, ScenarioConfig, SimulationRun } from '../../domain/model'
import { tinyCity } from '../../test-fixtures/tinyCity'
import { torontoNetwork as city } from '../../test-fixtures/toronto'
import {
  advanceRun, computeMetrics, createDemandTape, createRun, forecastBins, planRoutes, runComparison,
} from '../index'
import { roadGraph } from '../routing/roads'

// Daily dispatch on the real Toronto roads, with the modeled event to exercise announced demand.
const withEvent: ScenarioConfig = { ...DEFAULT_SCENARIO, name: TORONTO_EVENT.name, events: [TORONTO_EVENT] }

function expectConservation(run: SimulationRun) {
  const metrics = computeMetrics(run, run.config.assumptions)
  const { initialStoredL } = run.snapshot.totals
  expect(metrics.storedL + metrics.collectedL + metrics.overflowL).toBeCloseTo(initialStoredL + metrics.generatedL, 6)
  for (const bin of run.city.bins) {
    const ledger = run.binLedger[bin.id]
    const { fillL } = run.snapshot.bins[bin.id]
    expect(fillL).toBeGreaterThanOrEqual(0)
    expect(fillL).toBeLessThanOrEqual(bin.capacityL)
    expect(ledger.initialL + ledger.generatedL).toBeCloseTo(fillL + ledger.collectedL + ledger.overflowL, 7)
  }
}

describe('discrete-event simulation', () => {
  it('uses the same immutable state for incremental and direct execution', () => {
    const tape = createDemandTape(city, withEvent)
    const starting = createRun(city, withEvent, 'adaptive')
    const original = structuredClone(starting)
    const direct = advanceRun(starting, tape.endMinute, tape)
    const stepped = [60, 480, 482, 530, 560, 1440, 1925, 4110, 6573, tape.endMinute]
      .reduce((run, minute) => advanceRun(run, minute, tape), starting)
    expect(direct).toEqual(stepped)
    expect(starting).toEqual(original)
    expect(advanceRun(direct, direct.snapshot.minute, tape)).toBe(direct)
    expect(() => advanceRun(direct, 0, tape)).toThrow('Time must move forwards')
    expect(() => advanceRun(starting, 120, { ...tape, cityId: 'other' })).toThrow('Demand tape identity')
    expectConservation(stepped)
    expect(JSON.parse(JSON.stringify(stepped))).toEqual(stepped)
  })

  it('applies demand before a same-minute arrival and records overflow only once', () => {
    const config = {
      ...DEFAULT_SCENARIO, durationDays: 1, dispatchMinuteOfDay: 59,
      assumptions: { ...DEFAULT_SCENARIO.assumptions, truckSpeedKmh: 60 },
    }
    const serviceCity: City = { ...tinyCity, edges: [{ from: 'depot', to: 'bin-road', distanceKm: 1 }] }
    const starting = createRun(serviceCity, config, 'traditional')
    const tape: DemandTape = {
      ...createDemandTape(serviceCity, config),
      hours: Array.from({ length: 24 }, (_, index) => ({ minute: (index + 1) * 60, volumesL: [index === 0 ? 100 : 0] })),
    }
    const dispatch = advanceRun(starting, 59, tape)
    expect(dispatch.snapshot.totals.distanceKm).toBe(0)
    expect(dispatch.snapshot.totals.collectedL).toBe(0)
    expect(dispatch.events.at(-1)?.type).toBe('dispatch')
    expect(dispatch.timelines[0].segments).toEqual([
      { type: 'travel', startMinute: 59, endMinute: 60, fromNodeId: 'depot', toNodeId: 'bin-road' },
      { type: 'service', startMinute: 60, endMinute: 63, fromNodeId: 'bin-road', toNodeId: 'bin-road' },
      { type: 'travel', startMinute: 63, endMinute: 64, fromNodeId: 'bin-road', toNodeId: 'depot' },
    ])
    const arrival = advanceRun(dispatch, 60, tape)
    expect(arrival.events.filter(({ minute }) => minute === 60).map(({ type }) => type))
      .toEqual(['demand', 'overflow', 'travel', 'arrival', 'collection'])
    expect(arrival.snapshot.totals).toMatchObject({ collectedL: 100, overflowBinHours: 1, distanceKm: 1, stops: 0 })
    expect(arrival.snapshot.totals.overflowL).toBeCloseTo(starting.snapshot.bins['BIN-001'].fillL)
    expect(arrival.snapshot.bins['BIN-001']).toMatchObject({ fillL: 0, lastCollectionMinute: 60 })
    expect(arrival.snapshot.trucks['TRK-01']).toMatchObject({ status: 'service', loadL: 100 })
    const finished = advanceRun(arrival, 120, tape)
    expect(finished.events.filter(({ minute }) => minute === 64).map(({ type }) => type)).toEqual(['travel', 'depot', 'complete'])
    expect(finished.snapshot.totals).toMatchObject({ collectedL: 100, overflowBinHours: 1, distanceKm: 2, stops: 1, operatingMinutes: 5 })
    expect(finished.snapshot.totals.overflowL).toBe(arrival.snapshot.totals.overflowL)
    expect(finished.snapshot.trucks['TRK-01']).toMatchObject({ status: 'idle', nodeId: 'depot', loadL: 0 })
    expect(finished.completedRouteIds).toEqual([finished.timelines[0].id])
    expectConservation(finished)
  })

  it('reserves enough volume, runs one shift per truck, and follows valid road edges', () => {
    const config: ScenarioConfig = { ...withEvent, durationDays: 3,
      assumptions: { ...withEvent.assumptions, truckCapacityL: 5200, maxRouteMinutes: 125 },
    }
    const tape = createDemandTape(city, config)
    for (const policy of ['traditional', 'adaptive'] as const) {
      const run = advanceRun(createRun(city, config, policy), tape.endMinute, tape)
      expect(run.plans).toHaveLength(config.durationDays)
      expect(run.timelines).toHaveLength(run.completedRouteIds.length)
      const collectionEvents = run.events.filter((event) => event.type === 'collection')
      const total = collectionEvents.reduce((liters, event) => liters + event.collectedL, 0)
      expect(total).toBeCloseTo(run.snapshot.totals.collectedL, 7)
      const graph = roadGraph(city)
      for (const truck of Object.values(run.snapshot.trucks)) {
        expect(truck.status).toBe('idle')
        const routes = run.timelines.filter(({ route }) => route.truckId === truck.truckId)
        expect(routes.every((timeline, index) => index === 0 || routes[index - 1].endMinute <= timeline.startMinute)).toBe(true)
        for (const timeline of routes) {
          const total = collectionEvents.filter((event) => event.truckId === truck.truckId
            && event.minute >= timeline.startMinute && event.minute <= timeline.endMinute)
            .reduce((liters, event) => liters + event.collectedL, 0)
          expect(total).toBeLessThanOrEqual(config.assumptions.truckCapacityL)
          expect(timeline.segments[0].fromNodeId).toBe(city.depotNodeId)
          expect(timeline.segments.at(-1)?.toNodeId).toBe(city.depotNodeId)
          for (const segment of timeline.segments) {
            if (segment.type === 'travel') expect(graph.edgeDistance(segment.fromNodeId, segment.toNodeId)).toBeGreaterThan(0)
            else expect(segment.fromNodeId).toBe(segment.toNodeId)
          }
        }
      }
      expectConservation(run)
    }
  })

  it('keeps route previews and timeline inspection read-only', () => {
    const tape = createDemandTape(city, withEvent)
    const run = advanceRun(createRun(city, withEvent, 'adaptive'), 700, tape)
    const before = structuredClone(run)
    expect(run.timelines.length).toBeGreaterThan(0)
    const plan = planRoutes(city, run.snapshot, forecastBins(run.snapshot, city, withEvent), withEvent, 'adaptive')
    expect(plan.dispatchMinute).toBe(run.snapshot.minute)
    expect(run).toEqual(before)
  })
})

describe('paired comparison', () => {
  it('starts with identical storage and deposits the same seven days of demand', () => {
    const demandTape = createDemandTape(city, withEvent)
    const result = runComparison(city, withEvent, demandTape)
    const independent = runComparison(city, withEvent, demandTape)
    expect(result).toEqual(independent)
    expect(result.durationMinutes).toBe(7 * DAY_MINUTES)
    expect(result.traditionalSeries[0]).toEqual(result.adaptiveSeries[0])
    expect(result.traditionalSeries.map(({ metrics }) => metrics.generatedL))
      .toEqual(result.adaptiveSeries.map(({ metrics }) => metrics.generatedL))
    expect(result.traditional.generatedL).toBe(result.adaptive.generatedL)
    for (const value of [...Object.values(result.traditional), ...Object.values(result.differences)]) {
      expect(value === null || Number.isFinite(value)).toBe(true)
    }
    expect(JSON.parse(JSON.stringify(result))).toEqual(result)
  })

  it('includes a common close-out time when a late shift could pass midnight', () => {
    const config: ScenarioConfig = { ...DEFAULT_SCENARIO, durationDays: 1, dispatchMinuteOfDay: 1420 }
    const tape = createDemandTape(city, config)
    const result = runComparison(city, config, tape)
    expect(result.durationMinutes).toBe(config.dispatchMinuteOfDay + config.assumptions.maxRouteMinutes)
    expect(result.traditionalSeries.at(-1)?.minute).toBe(result.durationMinutes)
    expect(result.adaptiveSeries.at(-1)?.minute).toBe(result.durationMinutes)
    expect(result.traditional.generatedL).toBe(result.adaptive.generatedL)
    expect(result.traditionalSeries.at(-1)?.metrics).toEqual(result.traditional)
  })
})
