import { describe, expect, it } from 'vitest'
import { torontoCity } from '../../../test-fixtures/toronto'
import { roadGraph } from '../../../engine/routing/roads'
import {
  createNetwork,
  green,
  pose,
  seedTraffic,
  stepTraffic,
  type StreetArc,
  type Vehicle,
} from './trafficSimulation'

const network = createNetwork(torontoCity)
describe('illustrative Toronto traffic', () => {
  it('joins real directed road polylines into closed continuous journeys', () => {
    const roads = roadGraph(torontoCity)
    for (const loop of network.loops)
      loop.forEach((arc, i) => {
        expect(arc.to).toBe(loop[(i + 1) % loop.length].from)
        expect(arc.line).toEqual(roads.edgeGeometry(arc.from, arc.to))
        expect(arc.length).toBeGreaterThan(0)
      })
  })
  it('seeds 200 spaced vehicles reproducibly and clamps suspended frames', () => {
    const first = seedTraffic(network, 200),
      second = seedTraffic(network, 200)
    expect(first).toHaveLength(200)
    const values = (cars: Vehicle[]) => cars.map((v) => [v.id, v.x, v.y, v.heading, v.index])
    expect(values(first)).toEqual(values(second))
    first.forEach((a, i) =>
      first.slice(i + 1).forEach((b) => {
        if (a.route[a.index] === b.route[b.index])
          expect(Math.abs(a.distance - b.distance)).toBeGreaterThanOrEqual(0.00999)
      }),
    )
    const frozen = values(first)
    stepTraffic(first, 200, network.signals, 0, 0)
    expect(values(first)).toEqual(frozen)
    stepTraffic(first, 200, network.signals, 1, 30)
    stepTraffic(second, 200, network.signals, 1, 0.08)
    expect(values(first)).toEqual(values(second))
    expect(values(first)).not.toEqual(frozen)
  })
  it('places an eastbound car on the right and turns with the polyline', () => {
    const arc: StreetArc = {
      key: 'a>b',
      from: 'a',
      to: 'b',
      line: [
        { x: 0, y: 0 },
        { x: 0.1, y: 0 },
        { x: 0.1, y: 0.1 },
      ],
      lengths: [0, 0.1, 0.2],
      length: 0.2,
      approach: Math.PI / 2,
    }
    const car: Vehicle = {
      id: 0,
      kind: 0,
      route: [arc],
      index: 0,
      distance: 0.05,
      speed: 0.008,
      cruise: 0.008,
      x: 0,
      y: 0,
      heading: 0,
    }
    pose(car, 1)
    expect(car.x).toBeCloseTo(0.05)
    expect(car.y).toBeCloseTo(-0.0017, 5)
    car.distance = 0.15
    pose(car, 2)
    expect(car.heading).toBeCloseTo(Math.PI / 2)
    expect(car.x).toBeCloseTo(0.1017, 5)
  })
  it('queues at red then releases the leading car and its follower', () => {
    const arc: StreetArc = {
      key: 'w>e',
      from: 'w',
      to: 'e',
      line: [
        { x: 0, y: 0 },
        { x: 0.1, y: 0 },
      ],
      lengths: [0, 0.1],
      length: 0.1,
      approach: 0,
    }
    const back = { ...arc, from: 'e', to: 'w', key: 'e>w', line: [...arc.line].reverse(), approach: Math.PI }
    const cars = [0.093, 0.086].map((distance, id) => ({
      id,
      kind: 0,
      route: [arc, back],
      index: 0,
      distance,
      speed: 0.005,
      cruise: 0.009,
      x: 0,
      y: 0,
      heading: 0,
    }))
    const signal = { position: { x: 0.1, y: 0 }, offset: 0 },
      signals = new Map([['e', signal]])
    expect(green(signal, 0, 14)).toBe(false)
    for (let i = 0; i < 240; i++) stepTraffic(cars, 2, signals, 14 + i / 60, 1 / 60)
    expect(cars[0].index).toBe(0)
    expect(cars[0].distance).toBeCloseTo(0.095, 4)
    expect(cars[0].distance - cars[1].distance).toBeGreaterThanOrEqual(0.00649)
    for (let i = 0; i < 600; i++) stepTraffic(cars, 2, signals, 24 + i / 60, 1 / 60)
    expect(cars.map((v) => v.index)).toEqual([1, 1])
  })
})
