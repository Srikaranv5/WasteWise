import { readFileSync } from 'node:fs'
import { DEFAULT_SCENARIO, TORONTO_DEMAND, TORONTO_DISPATCH_MINUTE } from '../domain/config'
import type { City, GeographicCity, ScenarioConfig } from '../domain/model'
import { validateGeographicCity } from '../engine/world/datasets'

/** The bundled Riverside–Leslieville dataset, validated exactly as the app loads it. */
export const torontoCity: GeographicCity = validateGeographicCity(JSON.parse(readFileSync('src/data/toronto.json', 'utf8')))

/**
 * The same roads and receptacles without the published service calendar, so the engine falls back to one
 * dispatch per day at `dispatchMinuteOfDay`. Engine tests use it to check daily dispatch behaviour on a real network.
 */
export const torontoNetwork: City = { ...torontoCity, metadata: undefined }

/** The scenario the app runs on Toronto by default (see `scenarioConfig` in `state/operations.ts`). */
export const torontoScenario: ScenarioConfig = {
  ...DEFAULT_SCENARIO, dispatchMinuteOfDay: TORONTO_DISPATCH_MINUTE, demandAssumptions: TORONTO_DEMAND,
  collectionSchedule: torontoCity.metadata.collection,
}
