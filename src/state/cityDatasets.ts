import type { GeographicCity } from '../domain/model'
import { validateGeographicCity } from '../engine/world/datasets'

/** Fetches the bundled Toronto dataset from the app's own origin and validates it before use. */
export async function loadTorontoCity(): Promise<GeographicCity> {
  const { default: url } = await import('../data/toronto.json?url')
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Bundled dataset returned HTTP ${response.status}.`)
  return validateGeographicCity(await response.json())
}
