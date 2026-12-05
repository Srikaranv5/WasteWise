import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  DAY_MINUTES, DEFAULT_SCENARIO, RESPONSE_MINUTE_OF_DAY, RESPONSE_TRUCK_ID, TORONTO_DEMAND, TORONTO_DISPATCH_MINUTE,
} from '../../domain/config'
import type { City, Forecast, ScenarioConfig } from '../../domain/model'
import { advanceRun, createDemandTape, createRun, forecastBins, planRoutes, runComparison } from '..'
import { roadGraph } from '../routing/roads'
import { improveOrder, validateRoutePlan } from '../routing/optimization'
import { comparisonEndMinute, nextCollectionWindow, nextDispatchWindow, torontoInstant } from '../simulation/calendar'
import { roadPoints, truckPosition } from '../../features/city2d/mapPresentation'
import { validateGeographicCity } from './datasets'

const source: unknown = JSON.parse(readFileSync('src/data/toronto.json', 'utf8'))
const city = validateGeographicCity(source)
const config: ScenarioConfig = { ...DEFAULT_SCENARIO, dispatchMinuteOfDay: TORONTO_DISPATCH_MINUTE, demandAssumptions: TORONTO_DEMAND }

function expectMassBalance(run: ReturnType<typeof createRun>) {
  for (const [id, ledger] of Object.entries(run.binLedger)) {
    const bin = run.snapshot.bins[id]
    expect(ledger.initialL + ledger.generatedL).toBeCloseTo(ledger.collectedL + ledger.overflowL + bin.fillL, 7)
    expect(bin.fillL).toBeGreaterThanOrEqual(0)
  }
  const { initialStoredL, generatedL, collectedL, overflowL } = run.snapshot.totals
  expect(initialStoredL + generatedL).toBeCloseTo(collectedL + overflowL
    + Object.values(run.snapshot.bins).reduce((sum, bin) => sum + bin.fillL, 0), 7)
}

describe('offline Toronto city and graph', () => {
  it('validates imported geometry, provenance, snapped positions and directed reachability', () => {
    expect(city.metadata?.coverage).toEqual({ documentedBins: 94, estimatedBins: 0, matchedFrequencies: 92 })
    expect(city.metadata?.projection.crs).toBe('EPSG:26917')
    expect(city.nodes).toHaveLength(804)
    expect(city.edges).toHaveLength(944)
    expect(city.buildings).toHaveLength(1600)
    expect(city.nodes.every(({ id }) => roadGraph(city).supportsDepotRoundTrip(id))).toBe(true)
    expect(city.bins.every((bin) => bin.metadata?.provenance === 'municipal-record' && bin.metadata.snapDistanceMetres <= 40)).toBe(true)
    const oneWay = city.edges.find((edge) => edge.directed
      && !city.edges.some((candidate) => candidate.from === edge.to && candidate.to === edge.from))!
    expect(() => roadGraph(city).edgeDistance(oneWay.to, oneWay.from)).toThrow('Missing road segment')
    expect(roadGraph(city).path(oneWay.to, oneWay.from).nodeIds.length).toBeGreaterThan(2)
    const curved = city.edges.find((edge) => (edge.geometry?.length ?? 0) > 3)!
    const nodes = new Map(city.nodes.map((node) => [node.id, node]))
    expect(roadPoints(curved, nodes)).toEqual(curved.geometry)
    expect(curved.distanceKm).toBeGreaterThanOrEqual(Math.hypot(
      nodes.get(curved.from)!.position.x - nodes.get(curved.to)!.position.x,
      nodes.get(curved.from)!.position.y - nodes.get(curved.to)!.position.y,
    ) - 1e-8)
  })

  it('rejects malformed inputs and does not share asymmetric path caches between city instances', () => {
    expect(() => validateGeographicCity(null)).toThrow('Invalid Toronto dataset')
    expect(() => validateGeographicCity({ ...city, metadata: { ...city.metadata, version: 999 } })).toThrow('dataset identity or version')
    expect(() => validateGeographicCity({ ...city, edges: [{ ...city.edges[0], distanceKm: 99 }] })).toThrow('Road length differs')
    const fixture = (detour: number): City => ({ ...city, metadata: undefined, depotNodeId: 'a', bins: [],
      nodes: ['a', 'b', 'c'].map((id, x) => ({ id, position: { x, y: 0 } })), edges: [
        { from: 'a', to: 'b', distanceKm: 1, directed: true }, { from: 'b', to: 'c', distanceKm: 2, directed: true },
        { from: 'c', to: 'a', distanceKm: detour, directed: true },
      ] })
    expect(roadGraph(fixture(3)).path('b', 'a')).toEqual({ nodeIds: ['b', 'c', 'a'], distanceKm: 5 })
    expect(roadGraph(fixture(7)).path('b', 'a').distanceKm).toBe(9)
  })

  it('accounts for reversed internal arcs when improving a directed tour', () => {
    const bins = city.bins.slice(0, 2).map((bin, index) => ({ ...bin, nodeId: ['a', 'b'][index] }))
    const distances: Record<string, number> = { da: 4, ab: 1, bd: 4, db: 1, ba: 9, ad: 1 }
    const leg = (from: string, to: string) => ({ nodeIds: [from, to], km: distances[from + to], minutes: distances[from + to] })
    expect(improveOrder(bins, 'd', leg, 9, 30, true)).toEqual(bins)
  })
})

describe('Toronto collection schedules and accounting', () => {
  it('uses published frequencies and keeps the dated residential profile separate', () => {
    const required = new Map<string, number>()
    for (let after = -1, window = nextCollectionWindow(city, config, after); window && window.minute < 7 * DAY_MINUTES;
      after = window.minute, window = nextCollectionWindow(city, config, after)) {
      for (const id of window.requiredBinIds ?? []) required.set(id, (required.get(id) ?? 0) + 1)
    }
    for (const bin of city.bins) expect(required.get(bin.id)).toBe(bin.metadata?.collectionFrequency?.daysPerWeek ?? 5)
    const calendar = city.residentialCalendars?.find(({ id }) => id === 'Thursday1')
    if (!calendar) throw new Error('The pilot snapshot is missing Thursday1.')
    expect(calendar.events.find(({ date }) => date === '2026-01-02')?.categories).toContain('organic')
    expect(calendar.events.find(({ date }) => date === '2026-01-01')).toBeUndefined()
    expect(calendar.events.slice(1, 3).map(({ categories }) => categories.filter((category) => category !== 'organic')))
      .toEqual([['recycling'], ['general']])
    const residential = { serviceProfile: 'residential-curbside' as const, startDate: '2026-01-01', calendar }
    const withResidential = { ...config, collectionSchedule: residential }
    expect(nextCollectionWindow(city, withResidential, -1)).toBeUndefined()
    const household = { ...city.bins[0], category: 'organic' as const,
      metadata: { ...city.bins[0].metadata!, serviceProfile: 'residential-curbside' as const, serviceAreaId: calendar.id } }
    const mixed = { ...city, bins: [household, city.bins[1]] }
    expect(nextCollectionWindow(mixed, withResidential, -1)).toEqual({ minute: DAY_MINUTES + TORONTO_DISPATCH_MINUTE, requiredBinIds: [household.id] })
    expect(nextCollectionWindow(mixed, { ...withResidential, collectionSchedule: { ...residential, startDate: '2027-01-01' } }, -1)).toBeUndefined()
    expect(torontoInstant('2026-03-08', 150)).toBe(Date.parse('2026-03-08T07:30:00Z'))
    expect(torontoInstant('2026-11-01', 90)).toBe(Date.parse('2026-11-01T05:30:00Z'))
  })

  it('keeps the paired demand tape, routes, and mass balance deterministic for seven and fourteen days', () => {
    const tape = createDemandTape(city, config)
    const comparison = runComparison(city, config, tape)
    expect(runComparison(city, config, createDemandTape(city, config))).toEqual(comparison)
    expect(comparison.adaptive.generatedL).toBe(comparison.traditional.generatedL)
    expect(comparison.dataset?.datasetId).toBe('toronto')
    for (const policy of ['traditional', 'adaptive'] as const) {
      const run = advanceRun(createRun(city, config, policy), comparisonEndMinute(city, config), tape)
      expectMassBalance(run)
      expect(run.snapshot.totals.stops).toBe(run.events.filter((event) => event.type === 'collection').length)
      expect(run.plans.every((plan) => validateRoutePlan(city, config, plan).length === 0)).toBe(true)
      expect(run.plans.every((plan) => new Set(plan.routes.flatMap(({ stops }) => stops.map(({ binId }) => binId))).size
        === plan.routes.reduce((total, { stops }) => total + stops.length, 0))).toBe(true)
      const timeline = run.timelines.find(({ segments }) => segments.some(({ geometry }) => (geometry?.length ?? 0) > 2))!
      const segment = timeline.segments.find(({ geometry }) => (geometry?.length ?? 0) > 2)!
      const nodes = new Map(city.nodes.map((node) => [node.id, node]))
      const pose = truckPosition({ id: timeline.route.truckId, color: '', selected: false, parked: city.bounds.min, timeline },
        segment.startMinute, nodes)
      expect(pose.x).toBeCloseTo(segment.geometry![0].x, 8)
      expect(pose.y).toBeCloseTo(segment.geometry![0].y, 8)
      expect(segment.geometry).toEqual(roadGraph(city).edgeGeometry(segment.fromNodeId, segment.toNodeId))
    }
    const twoWeeks = { ...config, durationDays: 14 }
    const fortnight = runComparison(city, twoWeeks, createDemandTape(city, twoWeeks))
    expect(fortnight.durationMinutes).toBeGreaterThanOrEqual(14 * DAY_MINUTES)
    expect(fortnight.adaptive.generatedL).toBe(fortnight.traditional.generatedL)
  })

  it('sends only the reserve truck on a daytime response run, to bins forecast to overflow before the next shift', () => {
    const tape = createDemandTape(city, config)
    const shift = nextCollectionWindow(city, config, -1)!
    const window = nextDispatchWindow(city, config, -1)!
    expect(window).toEqual({ minute: RESPONSE_MINUTE_OF_DAY, requiredBinIds: [], response: { truckId: RESPONSE_TRUCK_ID, untilMinute: shift.minute } })
    expect(nextDispatchWindow(city, config, window.minute)).toEqual(shift)

    const start = createRun(city, config, 'adaptive')
    expect(planRoutes(city, start.snapshot, forecastBins(start.snapshot, city, config), config, 'adaptive').kind).toBeUndefined()
    const before = advanceRun(start, window.minute - 1, tape)
    const snapshot = { ...before.snapshot, minute: window.minute }
    const forecasts = forecastBins(snapshot, city, config)
    const plan = planRoutes(city, snapshot, forecasts, config, 'adaptive', window)
    expect(plan.kind).toBe('response')
    expect(plan.routes.map(({ truckId }) => truckId)).toEqual([RESPONSE_TRUCK_ID])
    expect(plan.unassignedUrgentBinIds).toEqual([])
    expect(plan.routes[0].stops.length).toBeGreaterThan(0)
    for (const { binId } of plan.routes[0].stops) {
      expect(forecasts[binId].etaFullHours! * 60).toBeLessThanOrEqual(shift.minute - window.minute)
    }
    expect(plan.dispatchMinute + plan.routes[0].durationMinutes).toBeLessThanOrEqual(shift.minute)
    expect(planRoutes(city, snapshot, forecasts, config, 'traditional', window).routes).toEqual([])

    const adaptive = advanceRun(createRun(city, config, 'adaptive'), shift.minute - 1, tape)
    expect(adaptive.plans.map(({ kind, routes }) => [kind, routes.map(({ truckId }) => truckId)])).toEqual([['response', [RESPONSE_TRUCK_ID]]])
    expect(adaptive.snapshot.totals.unassignedUrgent).toBe(0)
    expect(adaptive.snapshot.trucks[RESPONSE_TRUCK_ID].status).toBe('idle')
    expectMassBalance(adaptive)
    const traditional = advanceRun(createRun(city, config, 'traditional'), shift.minute - 1, tape)
    expect(traditional.plans).toEqual([])
    expect(traditional.events.some(({ type }) => type === 'dispatch')).toBe(false)
  })

  it('records required stops missed at the modeled deadline without losing mass or exposing future demand', () => {
    const constrained = { ...config, durationDays: 1, assumptions: { ...config.assumptions, truckCapacityL: 100 } }
    const tape = createDemandTape(city, constrained)
    const first = nextCollectionWindow(city, constrained, -1)!
    const start = createRun(city, constrained, 'adaptive')
    const forecasts = forecastBins(start.snapshot, city, constrained)
    const low = Object.fromEntries(Object.entries(forecasts).map(([id, forecast]) => [id, { ...forecast, eligible: false } satisfies Forecast]))
    expect(new Set(planRoutes(city, start.snapshot, low, constrained, 'adaptive').unassignedBinIds))
      .toEqual(new Set(first.requiredBinIds))
    const dispatch = advanceRun(start, first.minute, tape)
    expect(dispatch.snapshot.totals.missedService).toBe(0)
    const end = comparisonEndMinute(city, constrained)
    const closed = advanceRun(dispatch, end, tape)
    expect(closed).toEqual(advanceRun(start, end, tape))
    expect(closed.snapshot.totals.missedService).toBe(first.requiredBinIds!.length)
    expect(closed.events.filter((event) => event.type === 'missed-service')).toHaveLength(first.requiredBinIds!.length)
    expectMassBalance(closed)
  })
})
