import type { DemandTape, SimulationRun } from '../../domain/model'

// The operational clock arrives in batches. Undo only the deposits and pickups
// between the rendered truck position and the latest authoritative snapshot.
export function visualFill(run: SimulationRun, tape: DemandTape, end: number, interval: number) {
  const changes = new Map<string, { minute: number; litres: number }[]>()
  function add(id: string, minute: number, litres: number) {
    const track = changes.get(id)
    if (track) track.push({ minute, litres })
    else changes.set(id, [{ minute, litres }])
  }
  let lo = 0,
    hi = run.events.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (run.events[mid].minute <= end) lo = mid + 1
    else hi = mid
  }
  for (let i = lo - 1; i >= 0; i--) {
    const event = run.events[i]
    if (event.minute <= end - interval) break
    if (event.type === 'collection') add(event.binId, event.minute, -event.collectedL)
    if (event.type === 'overflow') add(event.binId, event.minute, -event.volumeL)
    if (event.type === 'demand') {
      const hour = tape.hours[event.minute / 60 - 1]
      run.city.bins.forEach((bin, index) => add(bin.id, event.minute, hour.volumesL[index]))
    }
  }
  return (id: string, minute: number) => {
    let fill = run.snapshot.bins[id].fillL
    for (const change of changes.get(id) ?? []) {
      if (change.minute <= minute) break
      fill -= change.litres
    }
    return Math.max(0, fill)
  }
}
