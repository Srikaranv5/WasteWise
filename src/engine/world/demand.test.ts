import { describe, expect, it } from 'vitest'
import { DEFAULT_SCENARIO, TORONTO_EVENT } from '../../domain/config'
import { torontoNetwork as city } from '../../test-fixtures/toronto'
import { createDemandTape } from './demand'

describe('hourly demand', () => {
  it('uses independent seeded variation, stable across horizon changes', () => {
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
    const config = { ...DEFAULT_SCENARIO, durationDays: 2 }
    const normal = createDemandTape(city, config)
    const event = createDemandTape(city, { ...config, events: [TORONTO_EVENT] })
    const outside = createDemandTape(city, { ...config, events: [{ ...TORONTO_EVENT, districtId: 'industrial' }] })
    expect(outside.hours).toEqual(normal.hours)
    for (const minute of [60, 1_080, 1_140, 1_680, 1_740]) {
      const index = minute / 60 - 1
      for (const [binIndex, bin] of city.bins.entries()) {
        const multiplier = bin.districtId === TORONTO_EVENT.districtId
          && minute > TORONTO_EVENT.startMinute && minute <= TORONTO_EVENT.endMinute ? TORONTO_EVENT.multiplier : 1
        expect(event.hours[index].volumesL[binIndex]).toBeCloseTo(normal.hours[index].volumesL[binIndex] * multiplier)
      }
    }
  })
})
