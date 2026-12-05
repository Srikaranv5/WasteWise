import { describe, expect, it } from 'vitest'
import { DAY_MINUTES, DEFAULT_CITY_SEED, DEFAULT_SCENARIO, fleet } from '../../domain/config'
import type { BinSpec, City, SimulationSnapshot } from '../../domain/model'
import { tinyCity } from '../../test-fixtures/tinyCity'
import { forecastBins } from '../forecast/forecast'
import { createCity } from '../world/city'
import { improveOrder, planRoutes, routeLeg, validateRoutePlan } from './optimization'
import { roadGraph, travelMinutes } from './roads'

const city = createCity(DEFAULT_CITY_SEED)
function snapshot(minute = 480): SimulationSnapshot {
  return {
    minute, trucks: {},
    bins: Object.fromEntries(city.bins.map((bin, index) => [bin.id, {
      binId: bin.id, fillL: bin.capacityL * (0.35 + index % 4 / 5),
      observedRateLPerHour: 0, lastCollectionMinute: null,
    }])),
    totals: { initialStoredL: 0, generatedL: 0, collectedL: 0, overflowL: 0, overflowBinHours: 0,
      distanceKm: 0, operatingMinutes: 0, stops: 0 },
  }
}

describe('shortest path', () => {
  it('chooses a shorter network path over a longer direct edge and caches it', () => {
    const graph = roadGraph({
      ...tinyCity,
      nodes: [...tinyCity.nodes, { id: 'corner', position: { x: 0.1, y: 0.1 } }],
      edges: [
        { from: 'depot', to: 'bin-road', distanceKm: 1 },
        { from: 'depot', to: 'corner', distanceKm: 0.1 },
        { from: 'corner', to: 'bin-road', distanceKm: 0.2 },
      ],
    })
    const path = graph.path('depot', 'bin-road')
    expect(path.nodeIds).toEqual(['depot', 'corner', 'bin-road'])
    expect(path.distanceKm).toBeCloseTo(0.3)
    expect(graph.path('depot', 'bin-road')).toBe(path)
    expect(graph.path('bin-road', 'depot').nodeIds).toEqual([...path.nodeIds].reverse())
    expect(graph.path('depot', 'depot')).toEqual({ nodeIds: ['depot'], distanceKm: 0 })
    expect(travelMinutes(0, 25)).toBe(0)
    expect(travelMinutes(0.4, 24)).toBe(1)
    expect(travelMinutes(0.401, 24)).toBe(2)
  })

  it('rejects bad references and disconnected paths explicitly', () => {
    expect(() => roadGraph({ ...tinyCity, edges: [{ from: 'missing', to: 'depot', distanceKm: 1 }] })).toThrow('Invalid road edge')
    expect(() => roadGraph({ ...tinyCity, edges: [] }).path('depot', 'bin-road')).toThrow('No road path')
  })
})

describe('collection plans', () => {
  for (const policy of ['traditional', 'adaptive'] as const) {
    it(`honors capacity, shifts, unique stops, and exact road paths for ${policy}`, () => {
      const current = structuredClone(snapshot())
      const original = structuredClone(current)
      const options = { ...DEFAULT_SCENARIO, assumptions: { ...DEFAULT_SCENARIO.assumptions, truckCapacityL: 3900, maxRouteMinutes: 80 } }
      const forecasts = forecastBins(current, city, options)
      const plan = planRoutes(city, current, forecasts, options, policy)
      expect(plan).toEqual(planRoutes(city, current, forecasts, options, policy))
      expect(current).toEqual(original)
      expect(plan.routes.length).toBe(fleet(options.assumptions).length)
      expect(plan.unassignedBinIds.length).toBeGreaterThan(0)
      expect(plan.unassignedBinIds.every((id) => plan.unassignedReasons[id]?.length > 0)).toBe(true)
      expect(validateRoutePlan(city, options, plan)).toEqual([])
      const ids = plan.routes.flatMap((route) => route.stops.map((stop) => stop.binId))
      expect(new Set(ids).size).toBe(ids.length)
      for (const route of plan.routes) {
        expect(route.reservedLoadL).toBeLessThanOrEqual(options.assumptions.truckCapacityL)
        expect(route.durationMinutes).toBeLessThanOrEqual(options.assumptions.maxRouteMinutes)
        expect(route.pathNodeIds[0]).toBe(city.depotNodeId)
        expect(route.pathNodeIds.at(-1)).toBe(city.depotNodeId)
        const distance = route.pathNodeIds.slice(1).reduce((km, to, index) =>
          km + roadGraph(city).edgeDistance(route.pathNodeIds[index], to), 0)
        expect(route.distanceKm).toBeCloseTo(distance)
      }
      if (policy === 'adaptive') {
        expect([...ids, ...plan.unassignedBinIds].sort()).toEqual(city.bins.filter((bin) => forecasts[bin.id].eligible).map(({ id }) => id).sort())
      }
    })
  }

  it('rotates fixed schedules without using fill to reorder baseline stops', () => {
    const morning = snapshot()
    const next = { ...morning, minute: morning.minute + DAY_MINUTES }
    const forecasts = forecastBins(morning, city, DEFAULT_SCENARIO)
    const baseline = planRoutes(city, morning, forecasts, DEFAULT_SCENARIO, 'traditional')
    const empty = { ...morning, bins: {} }
    const unchangedOrder = planRoutes(city, empty, {}, DEFAULT_SCENARIO, 'traditional')
    const tomorrow = planRoutes(city, next, forecasts, DEFAULT_SCENARIO, 'traditional')
    expect(baseline.routes.flatMap((route) => route.stops.map((stop) => stop.binId)))
      .toEqual(unchangedOrder.routes.flatMap((route) => route.stops.map((stop) => stop.binId)))
    expect(baseline.routes[0].stops[0].binId).not.toBe(tomorrow.routes[0].stops[0].binId)
  })

  it('explains physical constraints and plans no route when adaptive demand is low', () => {
    const current = snapshot()
    const forecasts = forecastBins(current, city, DEFAULT_SCENARIO)
    const capacity = { ...DEFAULT_SCENARIO, assumptions: { ...DEFAULT_SCENARIO.assumptions, truckCapacityL: 100 } }
    const noneFit = planRoutes(city, current, forecasts, capacity, 'adaptive')
    expect(noneFit.routes).toEqual([])
    expect(Object.values(noneFit.unassignedReasons).every((reason) => reason.includes('capacity exceeds'))).toBe(true)
    expect(planRoutes(city, { ...current, bins: {} }, {}, DEFAULT_SCENARIO, 'adaptive').unassignedBinIds).toEqual([])
  })

  it('accepts a 2-opt change only when it reduces distance and fits the shift', () => {
    const positions = [{ x: 0, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }, { x: 1, y: 0 }]
    const square: City = {
      ...tinyCity, depotNodeId: '0',
      nodes: positions.map((position, index) => ({ id: String(index), position })),
      edges: [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]].map(([a, b]) => ({
        from: String(a), to: String(b),
        distanceKm: Math.hypot(positions[a].x - positions[b].x, positions[a].y - positions[b].y),
      })),
    }
    const order: BinSpec[] = [2, 1, 3].map((id) => ({ ...tinyCity.bins[0], id: String(id), nodeId: String(id) }))
    const leg = routeLeg(roadGraph(square), 60)
    const perimeter = (bins: readonly BinSpec[]) => {
      const ids = ['0', ...bins.map((bin) => bin.nodeId), '0']
      return ids.slice(1).reduce((sum, to, index) => sum + leg(ids[index], to).km, 0)
    }
    const optimized = improveOrder(order, '0', leg, 6, 6)
    expect(perimeter(optimized)).toBe(4)
    expect(perimeter(optimized)).toBeLessThan(perimeter(order))
    expect(improveOrder(order, '0', leg, 6, 3)).toEqual(order)
    expect(order.map(({ id }) => id)).toEqual(['2','1','3'])
  })
})
