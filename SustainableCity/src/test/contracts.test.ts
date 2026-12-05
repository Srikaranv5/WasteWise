import { expect, it } from 'vitest'
import { toLeaflet, toWorld } from '../domain/geometry'
import { tinyCity } from '../test-fixtures/tinyCity'

it('maps the same geographic point into Leaflet and Three.js axes', () => {
  const point = tinyCity.districts[0].center
  expect(toLeaflet(point)).toEqual([0.5, 0.5])
  expect(toWorld(point, 0.2)).toEqual([5, 2, -5])
})
