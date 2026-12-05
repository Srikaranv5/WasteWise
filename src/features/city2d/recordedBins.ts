import type { BinState, DemandTape, SimulationRun } from '../../domain/model'
import { observeRate } from '../../engine/forecast/forecast'
import { announcedMultiplier, configuredRate } from '../../engine/world/demand'

// Build a read-only index over recorded events. No route planning, dispatch or collection writes.
export function recordedBins(run: SimulationRun, tape: DemandTape) {
  const tracks = new Map<string, { minute: number; state: BinState }[]>()
  for (const bin of run.city.bins)
    tracks.set(bin.id, [
      {
        minute: 0,
        state: {
          binId: bin.id,
          fillL: run.binLedger[bin.id].initialL,
          observedRateLPerHour: null,
          lastCollectionMinute: null,
        },
      },
    ])
  for (const event of run.events) {
    if (event.type === 'demand') {
      const hour = tape.hours[event.minute / 60 - 1]
      run.city.bins.forEach((bin, i) => {
        const track = tracks.get(bin.id)!,
          last = track.at(-1)!.state,
          volume = hour.volumesL[i]
        const accepted = Math.min(volume, Math.max(0, bin.capacityL - last.fillL))
        const observedRateLPerHour = observeRate(
          last.observedRateLPerHour,
          configuredRate(run.config, bin),
          accepted / announcedMultiplier(run.config, bin.districtId, event.minute - 30),
          volume > accepted,
        )
        track.push({
          minute: event.minute,
          state: { ...last, fillL: Math.min(bin.capacityL, last.fillL + accepted), observedRateLPerHour },
        })
      })
    } else if (event.type === 'collection') {
      const track = tracks.get(event.binId)!,
        last = track.at(-1)!.state
      track.push({
        minute: event.minute,
        state: { ...last, fillL: last.fillL - event.collectedL, lastCollectionMinute: event.minute },
      })
    }
  }
  return (minute: number): Readonly<Record<string, BinState>> =>
    Object.fromEntries(
      Array.from(tracks, ([id, track]) => {
        let lo = 0,
          hi = track.length
        while (lo + 1 < hi) {
          const mid = (lo + hi) >>> 1
          if (track[mid].minute <= minute) lo = mid
          else hi = mid
        }
        return [id, track[lo].state]
      }),
    )
}
