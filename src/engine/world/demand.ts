import { DAY_MINUTES } from '../../domain/config'
import type { BinSpec, City, DemandTape, DistrictKind, ScenarioConfig } from '../../domain/model'
import { torontoInstant } from '../simulation/calendar'
import { createRandom } from './random'

const dayShares: Record<DistrictKind, [number, number, number, number]> = {
  residential: [0.28, 1.28, 1.02, 1.42],
  commercial: [0.2, 0.98, 1.6, 0.85],
  downtown: [0.32, 1.18, 1.52, 1.0],
  industrial: [0.28, 1.2, 1.55, 0.52],
  recreational: [0.17, 0.52, 1.72, 1.15],
}
const localClock = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Toronto', weekday: 'short', hour: '2-digit', hourCycle: 'h23' })

export function configuredRate(config: ScenarioConfig, bin: BinSpec): number {
  return bin.baseRateLPerHour * (config.demandAssumptions?.rateScale ?? 1)
}

export function announcedMultiplier(config: ScenarioConfig, districtId: DistrictKind, minute: number): number {
  return config.events.reduce((multiplier, event) =>
    event.districtId === districtId && minute >= event.startMinute && minute < event.endMinute
      ? multiplier * event.multiplier
      : multiplier, 1)
}

export function createDemandTape(city: City, scenario: ScenarioConfig): DemandTape {
  if (!Number.isSafeInteger(scenario.durationDays) || scenario.durationDays < 1) {
    throw new RangeError('Simulation duration must be a positive whole number of days.')
  }
  const random = createRandom(scenario.demandSeed, 0x3eaa0959)
  const calendar = scenario.collectionSchedule ?? city.metadata?.collection
  const zero = calendar ? torontoInstant(calendar.startDate, 0) : null
  const variation = scenario.demandAssumptions?.hourlyVariation ?? 0.26
  const endMinute = scenario.durationDays * DAY_MINUTES
  const hours = Array.from({ length: endMinute / 60 }, (_, index) => {
    const minute = (index + 1) * 60
    // Each deposit summarizes the preceding hour. Use its midpoint for demand effects.
    const midpoint = minute - 30
    const local = zero === null ? undefined : Object.fromEntries(localClock.formatToParts(zero + midpoint * 60_000)
      .map(({ type, value }) => [type, value]))
    const hourOfDay = local ? Number(local.hour) : Math.floor(midpoint / 60) % 24
    const segment = hourOfDay < 6 ? 0 : hourOfDay < 11 ? 1 : hourOfDay < 17 ? 2 : 3
    const weekend = local ? local.weekday === 'Sat' || local.weekday === 'Sun' : Math.floor(midpoint / DAY_MINUTES) % 7 >= 5
    const volumesL = city.bins.map((bin) => {
      const dayShare = dayShares[bin.districtId][segment]
      const weekdayShare = !weekend ? 1 : scenario.demandAssumptions?.weekendMultiplier ?? (bin.districtId === 'recreational' ? 1.37
        : bin.districtId === 'industrial' || bin.districtId === 'commercial' ? 0.68 : 1.10)
      const categoryShare = bin.category === 'organic' && (hourOfDay === 12 || hourOfDay === 18) ? 1.3
        : bin.category === 'recycling' && weekend ? 1.08 : 1
      return configuredRate(scenario, bin) * dayShare * weekdayShare * categoryShare
        * (1 - variation + 2 * variation * random()) * announcedMultiplier(scenario, bin.districtId, midpoint)
    })
    return { minute, volumesL }
  })
  return { cityId: city.id, demandSeed: scenario.demandSeed, endMinute, hours }
}
