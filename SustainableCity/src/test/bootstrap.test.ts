import { describe, expect, it } from 'vitest'
import manifest from '../../package.json'

describe('application scaffold', () => {
  it('declares the tested Node release line', () => {
    expect(manifest.engines.node).toBe('>=22.12 <23')
  })
})
