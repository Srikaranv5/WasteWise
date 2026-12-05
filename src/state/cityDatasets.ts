import type { DatasetId } from '../domain/datasets'
import type { City } from '../domain/model'
import { validateGeographicCity } from '../engine/world/datasets'

export type DatasetLoader = (id: 'toronto') => Promise<City>

export async function loadGeographicCity(id: 'toronto'): Promise<City> {
  const { default: url } = await import('../data/toronto.json?url')
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Bundled dataset returned HTTP ${response.status}.`)
  return validateGeographicCity(await response.json(), id)
}

export function knownDataset(value: unknown): value is DatasetId {
  return value === 'harbor' || value === 'toronto'
}
