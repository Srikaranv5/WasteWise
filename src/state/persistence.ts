import { DEFAULT_ASSUMPTIONS } from '../domain/config'
import type { DemandAssumptions, OperatingAssumptions, Policy } from '../domain/model'
import { validAssumptions, validDemandAssumptions } from '../domain/validation'
import type { CityMode } from '../domain/views'

// Kept from the Toronto pilot so preferences saved before Harbor City was removed still load.
export const STORAGE_KEY = 'wastewise.preferences.toronto.v1'
export const SPEEDS = [1, 2, 4, 8] as const
export type Speed = typeof SPEEDS[number]
export type LiveScenario = 'standard' | 'event'
export interface Preferences {
  readonly mode: CityMode
  readonly speed: Speed
  readonly scenario: LiveScenario
  readonly livePolicy: Policy
  readonly assumptions: OperatingAssumptions
  readonly dispatchMinuteOfDay?: number
  readonly demandAssumptions?: DemandAssumptions
}
export const DEFAULT_PREFERENCES: Preferences = {
  mode: '3d', speed: 1, scenario: 'standard', livePolicy: 'adaptive', assumptions: DEFAULT_ASSUMPTIONS,
}
export type StorageAccess = () => Pick<Storage, 'getItem' | 'setItem'>

export function validSpeed(value: unknown): value is Speed {
  return SPEEDS.some((speed) => value === speed)
}

export function validDispatchMinute(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < 1_440
}

export function restorePreferences(storage: StorageAccess): Preferences {
  try {
    const raw = storage().getItem(STORAGE_KEY)
    if (!raw) return DEFAULT_PREFERENCES
    const envelope: unknown = JSON.parse(raw)
    if (typeof envelope !== 'object' || envelope === null || Reflect.get(envelope, 'version') !== 1) {
      return DEFAULT_PREFERENCES
    }
    const data: unknown = Reflect.get(envelope, 'data')
    if (typeof data !== 'object' || data === null) return DEFAULT_PREFERENCES
    const mode: unknown = Reflect.get(data, 'mode')
    const speed: unknown = Reflect.get(data, 'speed')
    const scenario: unknown = Reflect.get(data, 'scenario')
    const livePolicy: unknown = Reflect.get(data, 'livePolicy')
    const assumptions: unknown = Reflect.get(data, 'assumptions')
    const dispatchMinuteOfDay: unknown = Reflect.get(data, 'dispatchMinuteOfDay')
    const demandAssumptions: unknown = Reflect.get(data, 'demandAssumptions')
    return {
      mode: mode === '2d' || mode === '3d' ? mode : DEFAULT_PREFERENCES.mode,
      speed: validSpeed(speed) ? speed : DEFAULT_PREFERENCES.speed,
      scenario: scenario === 'standard' || scenario === 'event' ? scenario : DEFAULT_PREFERENCES.scenario,
      livePolicy: livePolicy === 'traditional' || livePolicy === 'adaptive' ? livePolicy : DEFAULT_PREFERENCES.livePolicy,
      assumptions: validAssumptions(assumptions) ? assumptions : DEFAULT_ASSUMPTIONS,
      ...(validDispatchMinute(dispatchMinuteOfDay) && { dispatchMinuteOfDay }),
      ...(validDemandAssumptions(demandAssumptions) && { demandAssumptions }),
    }
  } catch {
    return DEFAULT_PREFERENCES
  }
}

export function savePreferences(storage: StorageAccess, preferences: Preferences) {
  try {
    storage().setItem(STORAGE_KEY, JSON.stringify({ version: 1, data: preferences }))
  } catch {
    // A disabled or full storage area does not prevent a local simulation.
  }
}
