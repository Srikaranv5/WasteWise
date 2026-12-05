import { describe, expect, it } from 'vitest'
import { DEFAULT_CITY_SEED, DEFAULT_SCENARIO, FESTIVAL } from '../../domain/config'
import type { Point } from '../../domain/model'
import { createCity } from './city'
import { createDemandTape } from './demand'

describe('deterministic fictional city', () => {
  it('generates stable seeded geometry and a complete municipal inventory', () => {
    const city = createCity(DEFAULT_CITY_SEED)
    expect(city).toEqual(createCity(DEFAULT_CITY_SEED))
    expect(city.nodes).not.toEqual(createCity(DEFAULT_CITY_SEED + 1).nodes)
    expect(city.bins).toHaveLength(100)
    expect(city.nodes).toHaveLength(64)
    expect(city.districts).toHaveLength(5)
    expect(new Set(city.bins.map(({ id }) => id)).size).toBe(100)
    for (const district of city.districts) {
      expect(city.bins.filter((bin) => bin.districtId === district.id)).toHaveLength(20)
    }
    expect(city.buildings.length).toBeGreaterThan(100)
    expect(city.trees.length).toBeGreaterThan(30)
    expect(city.bins.every((bin) => bin.capacityL > 0 && bin.baseRateLPerHour > 0)).toBe(true)
  })

  it('connects every valid bin node to the depot over positive road edges', () => {
    const city = createCity(11)
    const nodes = new Map(city.nodes.map((node) => [node.id, node]))
    const adjacency = new Map(city.nodes.map((node) => [node.id, [] as string[]]))
    for (const edge of city.edges) {
      const from = nodes.get(edge.from)
      const to = nodes.get(edge.to)
      expect(from).toBeDefined()
      expect(to).toBeDefined()
      expect(edge.distanceKm).toBeGreaterThan(0)
      if (from && to) {
        expect(edge.distanceKm).toBeCloseTo(Math.hypot(from.position.x - to.position.x, from.position.y - to.position.y))
        adjacency.get(edge.from)?.push(edge.to)
        adjacency.get(edge.to)?.push(edge.from)
      }
    }
    const connected = new Set([city.depotNodeId])
    const queue = [city.depotNodeId]
    for (const node of queue) {
      for (const neighbor of adjacency.get(node) ?? []) {
        if (!connected.has(neighbor)) {
          connected.add(neighbor)
          queue.push(neighbor)
        }
      }
    }
    expect(connected.size).toBe(city.nodes.length)
    expect(city.bins.every((bin) => connected.has(bin.nodeId))).toBe(true)
  })

  it.each([DEFAULT_CITY_SEED, 11])('keeps the southeast depot block clear for seed %i', (seed) => {
    const city = createCity(seed)
    const depot = city.nodes.find(({ id }) => id === city.depotNodeId)?.position
    if (!depot) throw new Error('Expected a depot road node.')

    const roadPositions = city.nodes.map(({ position }) => position)
    const east = Math.min(...roadPositions.filter(({ x, y }) => y === depot.y && x > depot.x).map(({ x }) => x))
    const south = Math.max(...roadPositions.filter(({ x, y }) => x === depot.x && y < depot.y).map(({ y }) => y))
    expect(Number.isFinite(east) && Number.isFinite(south)).toBe(true)

    const overlapsDepotBlock = ({ x, y }: Point, halfWidth = 0, halfDepth = 0) =>
      x + halfWidth > depot.x && x - halfWidth < east && y + halfDepth > south && y - halfDepth < depot.y

    expect(city.bins.filter(({ position }) => overlapsDepotBlock(position))).toEqual([])
    expect(city.trees.filter((position) => overlapsDepotBlock(position))).toEqual([])
    expect(city.buildings.filter(({ position, widthKm, depthKm }) =>
      overlapsDepotBlock(position, widthKm / 2, depthKm / 2))).toEqual([])
  })

  it('keeps every building footprint clear of adjacent roads', () => {
    const city = createCity(DEFAULT_CITY_SEED)
    for (const building of city.buildings) {
      const nearestX = Math.min(...city.nodes.map((node) => Math.abs(node.position.x - building.position.x)))
      const nearestY = Math.min(...city.nodes.map((node) => Math.abs(node.position.y - building.position.y)))
      expect(nearestX - building.widthKm / 2).toBeGreaterThan(0.02)
      expect(nearestY - building.depthKm / 2).toBeGreaterThan(0.02)
    }
  })
})

describe('hourly demand', () => {
  it('uses independent seeded variation, stable across horizon changes', () => {
    const city = createCity(DEFAULT_CITY_SEED)
    const config = { ...DEFAULT_SCENARIO, durationDays: 2 }
    const tape = createDemandTape(city, config)
    expect(tape).toEqual(createDemandTape(city, config))
    expect(tape.hours).toHaveLength(48)
    expect(tape.hours[0].minute).toBe(60)
    expect(tape.hours.at(-1)?.minute).toBe(tape.endMinute)
    expect(createDemandTape(city, { ...config, durationDays: 1 }).hours).toEqual(tape.hours.slice(0, 24))
    expect(createDemandTape(city, { ...config, demandSeed: 109 }).hours).not.toEqual(tape.hours)
  })

  it('changes only the announced district and event period', () => {
    const city = createCity(DEFAULT_CITY_SEED)
    const config = { ...DEFAULT_SCENARIO, durationDays: 2 }
    const normal = createDemandTape(city, config)
    const festival = createDemandTape(city, { ...config, events: [FESTIVAL] })
    for (const minute of [60, 360, 420, 1560, 1620]) {
      const index = minute / 60 - 1
      for (const [binIndex, bin] of city.bins.entries()) {
        const multiplier = bin.districtId === FESTIVAL.districtId && minute > FESTIVAL.startMinute && minute <= FESTIVAL.endMinute
          ? FESTIVAL.multiplier : 1
        expect(festival.hours[index].volumesL[binIndex]).toBeCloseTo(normal.hours[index].volumesL[binIndex] * multiplier)
      }
    }
  })
})
