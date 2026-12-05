import type { City } from '../domain/model'

export const tinyCity = {
  id: 'tiny', seed: 1, name: 'Tiny Test City',
  nodes: [{ id: 'depot', position: { x: 0, y: 0 } }, { id: 'bin-road', position: { x: 0.25, y: 0 } }],
  edges: [{ from: 'depot', to: 'bin-road', distanceKm: 0.25 }],
  districts: [{ id: 'residential', name: 'Residential', color: '#48ae99',
    center: { x: 0.5, y: 0.5 }, boundary: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }] }],
  bins: [{ id: 'BIN-001', districtId: 'residential', nodeId: 'bin-road', position: { x: 0.25, y: 0.01 },
    category: 'general', capacityL: 100, baseRateLPerHour: 5 }],
  buildings: [], trees: [], depotNodeId: 'depot',
  bounds: { min: { x: 0, y: 0 }, max: { x: 1, y: 1 } },
} as const satisfies City
