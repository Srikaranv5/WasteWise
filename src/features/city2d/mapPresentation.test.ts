import { describe, expect, it } from 'vitest'
import { DEFAULT_SCENARIO } from '../../domain/config'
import type { RouteTimeline, SimulationRun } from '../../domain/model'
import type { CityFilters } from '../../domain/views'
import { tinyCity } from '../../test-fixtures/tinyCity'
import { getBinMarkers, liveTimeline, nodePoints, truckPosition, type TruckMarker } from './mapPresentation'

const defaultFilters: CityFilters = { search: '', district: 'all', category: 'all', fill: 'all' }
const timeline: RouteTimeline = {
  id: 'route-1', planId: 'plan-1', startMinute: 60, endMinute: 71,
  route: {
    truckId: 'TRK-01', pathNodeIds: ['depot', 'bin-road', 'depot'],
    stops: [{ binId: 'BIN-001', nodeId: 'bin-road', plannedPickupL: 95, arrivalMinute: 64, serviceMinutes: 3 }],
    distanceKm: 0.5, durationMinutes: 11, plannedLoadL: 95, reservedLoadL: 100,
  },
  segments: [
    { type: 'travel', startMinute: 60, endMinute: 64, fromNodeId: 'depot', toNodeId: 'bin-road' },
    { type: 'service', startMinute: 64, endMinute: 67, fromNodeId: 'bin-road', toNodeId: 'bin-road' },
    { type: 'travel', startMinute: 67, endMinute: 71, fromNodeId: 'bin-road', toNodeId: 'depot' },
  ],
}
const truck: TruckMarker = {
  id: 'TRK-01', color: '#42c79b', timeline, parked: tinyCity.nodes[0].position, selected: true,
}

const run: SimulationRun = {
  city: tinyCity,
  config: DEFAULT_SCENARIO,
  policy: 'adaptive',
  snapshot: {
    minute: 64,
    bins: { 'BIN-001': { binId: 'BIN-001', fillL: 95, observedRateLPerHour: 5, lastCollectionMinute: null } },
    trucks: { 'TRK-01': { truckId: 'TRK-01', nodeId: 'bin-road', loadL: 0, routeId: 'route-1', status: 'service' } },
    totals: {
      initialStoredL: 95, generatedL: 0, collectedL: 0, overflowL: 0,
      overflowBinHours: 0, distanceKm: 0.25, operatingMinutes: 4, stops: 0,
    },
  },
  events: [], plans: [], timelines: [timeline], completedRouteIds: [], series: [], binLedger: {},
}
const nodes = new Map(tinyCity.nodes.map((node) => [node.id, node]))

describe('shared city rendering data', () => {
  it('combines filters and derives the fill legend from actual stored volume', () => {
    expect(getBinMarkers(tinyCity, run, { ...defaultFilters, search: ' bin-001 ' })).toMatchObject([
      { fraction: 0.95, color: '#f87171' },
    ])
    expect(getBinMarkers(tinyCity, run, { ...defaultFilters, fill: 'high' })).toEqual([])
    expect(getBinMarkers(tinyCity, run, { ...defaultFilters, category: 'recycling' })).toEqual([])
    expect(getBinMarkers(tinyCity, run, { ...defaultFilters, district: 'commercial' })).toEqual([])
  })

  it('uses only intact path geometry and never bridges an unknown reference', () => {
    expect(nodePoints(timeline.route.pathNodeIds, nodes)).toEqual([
      { x: 0, y: 0 }, { x: 0.25, y: 0 }, { x: 0, y: 0 },
    ])
    expect(nodePoints(['depot', 'missing', 'bin-road'], nodes)).toEqual([])
  })

  it('interpolates between road nodes, holds at service and returns to the depot', () => {
    expect(truckPosition(truck, 62, nodes)).toMatchObject({ x: 0.125, y: 0, service: false })
    expect(truckPosition(truck, 65, nodes)).toMatchObject({ x: 0.25, y: 0, bearing: 0, service: true })
    expect(truckPosition(truck, 68, nodes)).toMatchObject({ x: 0.1875, y: 0, bearing: Math.PI, service: false })
    expect(truckPosition(truck, 80, nodes)).toMatchObject({ x: 0, y: 0, service: false })
  })

  it('finds the ledger timeline for a live truck and discards stale completed routes', () => {
    expect(liveTimeline(run, 'TRK-01', 0)).toBe(timeline)
    const later = {
      ...run, snapshot: {
        ...run.snapshot, minute: 80,
        trucks: { 'TRK-01': { ...run.snapshot.trucks['TRK-01'], routeId: null } },
      },
    }
    expect(liveTimeline(later, 'TRK-01', 0)).toBeNull()
    expect(liveTimeline(later, 'TRK-01', 10)).toBe(timeline)
  })
})
