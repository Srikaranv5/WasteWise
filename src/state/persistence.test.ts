import { expect, it } from 'vitest'
import { DEFAULT_ASSUMPTIONS } from '../domain/config'
import { DEFAULT_PREFERENCES, restorePreferences, savePreferences, STORAGE_KEY } from './persistence'

function memoryStorage() {
  const values = new Map<string, string>()
  const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) }
  return { values, storage: () => storage }
}

it('round-trips only versioned, validated preferences', () => {
  const { storage, values } = memoryStorage()
  const prefs = { ...DEFAULT_PREFERENCES, speed: 4, mode: '2d' } as const
  savePreferences(storage, prefs)
  expect(restorePreferences(storage)).toEqual(prefs)
  expect(JSON.parse(values.get(STORAGE_KEY) ?? '')).toEqual({ version: 1, data: prefs })
})

it('recovers from corrupt data, unknown versions, and unavailable storage', () => {
  const { storage, values } = memoryStorage()
  for (const corrupt of ['[', 'null', '{"version":3,"data":{}}']) {
    values.set(STORAGE_KEY, corrupt)
    expect(restorePreferences(storage)).toEqual(DEFAULT_PREFERENCES)
  }
  const unavailable = () => { throw new Error('Storage disabled') }
  expect(restorePreferences(unavailable)).toEqual(DEFAULT_PREFERENCES)
  expect(() => savePreferences(unavailable, DEFAULT_PREFERENCES)).not.toThrow()
})

it('restores valid fields and replaces bad settings', () => {
  const { storage, values } = memoryStorage()
  values.set(STORAGE_KEY, JSON.stringify({ version: 1, data: {
    mode: '2d', speed: -1, scenario: 'festival', livePolicy: 'unknown',
    assumptions: { ...DEFAULT_ASSUMPTIONS, truckSpeedKmh: 0 },
  } }))
  expect(restorePreferences(storage)).toEqual({ ...DEFAULT_PREFERENCES, mode: '2d', scenario: 'festival' })
})
