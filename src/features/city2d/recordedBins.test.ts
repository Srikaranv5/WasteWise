import { expect, it } from 'vitest'
import { advanceRun, createDemandTape, createRun } from '../../engine'
import { torontoCity, torontoScenario } from '../../test-fixtures/toronto'
import { visualFill } from './visualFill'
import { recordedBins } from './recordedBins'
it('reads the same bin state before and after a recorded pickup, including scrub backwards', () => {
  const start = createRun(torontoCity, torontoScenario, 'adaptive')
  const tape = createDemandTape(torontoCity, torontoScenario)
  const completed = advanceRun(start, 1800, tape)
  const pickup = completed.events.find((e) => e.type === 'collection' && e.collectedL > 0)!
  const end = JSON.stringify(completed.snapshot)
  const read = recordedBins(completed, tape)
  for (const minute of [pickup.minute - 1, pickup.minute, 1800, 0, pickup.minute - 1]) {
    expect(read(minute)).toEqual(advanceRun(start, minute, tape).snapshot.bins)
  }
  expect(JSON.stringify(completed.snapshot)).toBe(end)
})

it('aligns rendered live fill with the truck clock across grouped pickups and deposits', () => {
  const start = createRun(torontoCity, torontoScenario, 'adaptive')
  const tape = createDemandTape(torontoCity, torontoScenario)
  const run = advanceRun(start, 1440, tape)
  const fill = visualFill(run, tape, 1440, 240)
  for (const minute of [1200, 1240, 1319, 1320, 1439, 1440]) {
    const snapshot = advanceRun(start, minute, tape).snapshot
    for (const bin of torontoCity.bins) expect(fill(bin.id, minute)).toBeCloseTo(snapshot.bins[bin.id].fillL, 8)
  }
})
