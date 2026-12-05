import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import type { City } from '../domain/model'
import * as engine from '../engine'
import { validateGeographicCity } from '../engine/world/datasets'
import { createOperationsStore } from './operations'
import { restoreDataset, STORAGE_KEY, type StorageAccess } from './persistence'

function memoryStorage(): StorageAccess {
  const values = new Map<string, string>()
  return () => ({ getItem: (key) => values.get(key) ?? null, setItem: (key, value) => { values.set(key, value) } })
}

function torontoCity() { return validateGeographicCity(JSON.parse(readFileSync('src/data/toronto.json', 'utf8'))) }

describe('dataset switching', () => {
  it('cancels a stale load and keeps the prior city usable', async () => {
    const storage = memoryStorage()
    let resolve: (city: City) => void = () => { throw new Error('Loader never started.') }
    const store = createOperationsStore(engine, storage, () => new Promise((done) => { resolve = done }))
    store.getState().play()
    const load = store.getState().switchDataset('toronto')
    expect(store.getState()).toMatchObject({ dataset: 'harbor', datasetLoading: 'toronto', playing: false })
    await store.getState().switchDataset('harbor')
    resolve(torontoCity())
    await load
    expect(store.getState()).toMatchObject({ dataset: 'harbor', datasetLoading: null })
    expect(restoreDataset(storage)).toBe('harbor')
  })

  it('cancels incompatible comparison work and keeps legacy and Toronto preferences isolated', async () => {
    vi.useFakeTimers()
    try {
      const storage = memoryStorage()
      storage().setItem(STORAGE_KEY, JSON.stringify({ version: 1, data: { speed: 4, mode: '2d' } }))
      const store = createOperationsStore(engine, storage, async () => torontoCity())
      store.getState().selectBin('BIN-001')
      store.getState().runComparison()
      expect(store.getState().comparing).toBe(true)
      await store.getState().switchDataset('toronto')
      await vi.runAllTimersAsync()
      expect(store.getState()).toMatchObject({ dataset: 'toronto', selectedBinId: null, comparison: null, comparing: false,
        preferences: { speed: 1, mode: '3d' } })
      expect(store.getState().run.city).toBe(store.getState().city)
      expect(store.getState().tape.cityId).toBe(store.getState().city.id)
      store.getState().setSpeed(2)
      store.getState().updateDispatchMinute(1_260)
      await store.getState().switchDataset('harbor')
      expect(store.getState()).toMatchObject({ dataset: 'harbor', preferences: { speed: 4, mode: '2d' } })
      await store.getState().switchDataset('toronto')
      expect(store.getState()).toMatchObject({ dataset: 'toronto', preferences: { speed: 2, dispatchMinuteOfDay: 1_260 } })
      expect(restoreDataset(storage)).toBe('toronto')
    } finally {
      vi.useRealTimers()
    }
  })
})
