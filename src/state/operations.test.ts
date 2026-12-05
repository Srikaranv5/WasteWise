import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as engine from '../engine'
import { DEFAULT_ASSUMPTIONS, DEFAULT_SCENARIO } from '../domain/config'
import { torontoCity } from '../test-fixtures/toronto'
import { bindClock, createOperationsStore, dispatchEndMinute, LIVE_TICK_MS } from './operations'

describe('shared operations state', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  function startStore() {
    return createOperationsStore(engine, torontoCity, () => ({ getItem: () => null, setItem: () => {} }))
  }

  it('uses one clock, stops on cleanup, and remounts cleanly', () => {
    const store = startStore()
    const clean = bindClock(store)
    const duplicate = bindClock(store)
    store.getState().play()
    vi.advanceTimersByTime(LIVE_TICK_MS * 2)
    expect(store.getState().run.snapshot.minute).toBe(60)
    duplicate()
    clean()
    vi.advanceTimersByTime(LIVE_TICK_MS)
    expect(store.getState().run.snapshot.minute).toBe(60)
    const remount = bindClock(store)
    vi.advanceTimersByTime(LIVE_TICK_MS)
    expect(store.getState().run.snapshot.minute).toBe(90)
    store.getState().reset()
    expect(vi.getTimerCount()).toBe(0)
    expect(store.getState().run.snapshot.minute).toBe(0)
    remount()
  })

  it('keeps one selected bin when changing map modes', () => {
    const store = startStore()
    const id = store.getState().city.bins[0].id
    store.getState().selectBin(id)
    store.getState().setMode('2d')
    expect(store.getState().selectedBinId).toBe(id)
    store.getState().setMode('3d')
    expect(store.getState().selectedBinId).toBe(id)
    store.getState().selectBin('invalid')
    expect(store.getState().selectedBinId).toBeNull()
  })

  it('keeps route previews and replay separate from the simulation ledger', () => {
    const store = startStore()
    const beforePreview = store.getState().run
    store.getState().previewRoutes()
    expect(store.getState().plan?.routes.length).toBeGreaterThan(0)
    expect(store.getState().run).toBe(beforePreview)
    store.getState().advanceTo(dispatchEndMinute(store.getState().run.config, store.getState().city))
    const beforeReplay = store.getState().run
    const timeline = beforeReplay.timelines.find((item) => beforeReplay.completedRouteIds.includes(item.id))
    expect(timeline).toBeDefined()
    if (!timeline) throw new Error('Expected a completed route')
    store.getState().startReplay(timeline)
    const clean = bindClock(store)
    vi.advanceTimersByTime(LIVE_TICK_MS)
    expect(store.getState().replay?.minute).toBeGreaterThan(timeline.startMinute)
    expect(store.getState().run).toBe(beforeReplay)
    store.getState().clearReplay()
    expect(vi.getTimerCount()).toBe(0)
    clean()
  })

  it('invalidates pending and completed comparisons after configuration changes', () => {
    const store = startStore()
    store.getState().runComparison()
    store.getState().configureScenario('event')
    vi.runAllTimers()
    expect(store.getState().comparison).toBeNull()
    expect(store.getState().comparing).toBe(false)
    store.getState().configureComparison({ ...DEFAULT_SCENARIO, durationDays: 1 })
    store.getState().runComparison()
    vi.runAllTimers()
    expect(store.getState().comparison?.config.durationDays).toBe(1)
    store.getState().updateAssumptions({ ...DEFAULT_ASSUMPTIONS, fuelLPerKm: 0.5 })
    expect(store.getState().comparison).toBeNull()
    expect(store.getState().run.config.assumptions.fuelLPerKm).toBe(0.5)
  })

  it('keeps saved preferences through a demo and saves only later changes', () => {
    const custom = { ...DEFAULT_ASSUMPTIONS, fuelPricePerL: 2.1 }
    let saved: string | null = JSON.stringify({
      version: 1, data: { mode: '2d', speed: 4, scenario: 'standard', livePolicy: 'traditional', assumptions: custom },
    })
    const storage = () => ({ getItem: () => saved, setItem: (_key: string, value: string) => { saved = value } })
    const store = createOperationsStore(engine, torontoCity, storage)
    const before = saved
    store.getState().startDemo()
    expect(store.getState().preferences.assumptions.fuelPricePerL).toBe(DEFAULT_ASSUMPTIONS.fuelPricePerL)
    store.getState().configureScenario('event')
    store.getState().setSpeed(8)
    expect(saved).toBe(before)
    store.getState().setDemoStep(null)
    expect(saved).toBe(before)
    store.getState().setSpeed(2)
    const data = JSON.parse(saved ?? '{}').data
    expect(data).toEqual({ mode: '2d', speed: 2, scenario: 'standard', livePolicy: 'traditional', assumptions: custom })
  })

  it('stops the live clock at the end of the 30-day demand tape', () => {
    const store = startStore()
    const end = store.getState().tape.endMinute
    expect(end).toBe(30 * 1_440)
    store.getState().advanceTo(end + 500)
    expect(store.getState().run.snapshot.minute).toBe(end)
    store.getState().play()
    expect(store.getState().playing).toBe(false)
    store.getState().step()
    expect(store.getState().run.snapshot.minute).toBe(end)
    expect(store.getState().error).toBeNull()
  })

  it('rejects invalid fleet settings before recreating the live run', () => {
    const store = startStore()
    const previous = store.getState().run
    store.getState().updateAssumptions({ ...DEFAULT_ASSUMPTIONS, truckSpeedKmh: 0 })
    expect(store.getState().settingsError).toBeTruthy()
    expect(store.getState().run).toBe(previous)
  })
})
