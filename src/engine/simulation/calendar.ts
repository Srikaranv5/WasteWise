import { DAY_MINUTES, RESPONSE_MINUTE_OF_DAY, RESPONSE_TRUCK_ID } from '../../domain/config'
import type { CollectionSchedule } from '../../domain/datasets'
import type { City, ScenarioConfig } from '../../domain/model'

const minuteMs = 60_000
const timeZone = 'America/Toronto'
const wallFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

function civilDate(date: string): number {
  const civil = /^\d{4}-\d{2}-\d{2}$/.test(date) ? Date.parse(date + 'T00:00:00Z') : NaN
  if (!Number.isFinite(civil) || dateString(civil) !== date) throw new RangeError(`Invalid collection date ${date}.`)
  return civil
}

function dateString(civil: number) { return new Date(civil).toISOString().slice(0, 10) }

function wallValue(instant: number): number {
  const parts = Object.fromEntries(wallFormatter.formatToParts(instant).map(({ type, value }) => [type, Number(value)]))
  return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute)
}

export function torontoInstant(date: string, minuteOfDay: number): number {
  if (!Number.isInteger(minuteOfDay) || minuteOfDay < 0 || minuteOfDay >= DAY_MINUTES) {
    throw new RangeError('Invalid collection time.')
  }
  const civil = civilDate(date) + minuteOfDay * minuteMs
  const dayMs = DAY_MINUTES * minuteMs
  const offsets = new Set([civil - dayMs, civil + dayMs].map((instant) => wallValue(instant) - instant))
  const candidates = [...offsets].map((offset) => civil - offset).sort((a, b) => a - b)
  // Use the first occurrence during the autumn fold. In the spring gap, advance by the offset change.
  return candidates.find((instant) => wallValue(instant) === civil)
    ?? candidates.find((instant) => wallValue(instant) > civil)!
}

export function torontoClock(startDate: string, minute: number) {
  const instant = torontoInstant(startDate, 0) + Math.floor(minute) * minuteMs
  const values = Object.fromEntries(wallFormatter.formatToParts(instant).map(({ type, value }) => [type, value]))
  return { date: `${values.year}-${values.month}-${values.day}`, time: `${values.hour}:${values.minute}` }
}
export interface CollectionWindow {
  readonly minute: number
  readonly requiredBinIds?: readonly string[]
  /** A daytime response window: only this truck goes, nothing is required, and it must be back before untilMinute. */
  readonly response?: { readonly truckId: string; readonly untilMinute: number }
}

interface CollectionWindows {
  readonly windows: readonly CollectionWindow[]
  readonly responses: readonly CollectionWindow[]
  readonly byBin: ReadonlyMap<string, readonly number[]>
}

const schedules = new WeakMap<City, WeakMap<ScenarioConfig, CollectionWindows>>()

function phaseFor(id: string): number {
  let phase = 0
  for (const character of id) phase = (phase * 31 + character.charCodeAt(0)) % 7
  return phase
}

function buildWindows(city: City, config: ScenarioConfig, schedule: CollectionSchedule): CollectionWindows {
  const start = civilDate(schedule.startDate)
  const zero = torontoInstant(schedule.startDate, 0)
  const windows = new Map<number, Set<string>>()
  const eligible = city.bins.filter((bin) => bin.metadata?.serviceProfile === schedule.serviceProfile)
  function add(date: string, minuteOfDay: number, ids: readonly string[]) {
    const minute = (torontoInstant(date, minuteOfDay) - zero) / minuteMs
    if (minute < 0) return
    const target = windows.get(minute) ?? new Set<string>()
    for (const id of ids) target.add(id)
    windows.set(minute, target)
  }
  if (schedule.serviceProfile === 'public-litter') {
    if (!Number.isInteger(schedule.fallbackDaysPerWeek) || schedule.fallbackDaysPerWeek < 1 || schedule.fallbackDaysPerWeek > 7) {
      throw new RangeError('Invalid modeled collection frequency.')
    }
    const bins = eligible.map((bin) => ({
      id: bin.id, days: bin.metadata?.collectionFrequency?.daysPerWeek ?? schedule.fallbackDaysPerWeek,
      phase: phaseFor(bin.id),
    }))
    for (let day = 0; day <= config.durationDays + 8; day += 1) {
      const civil = start + day * DAY_MINUTES * minuteMs
      const weekday = new Date(civil).getUTCDay()
      const due = bins.filter(({ days, phase }) => ((weekday + phase) * days) % 7 < days).map(({ id }) => id)
      add(dateString(civil), config.dispatchMinuteOfDay, due)
    }
  } else {
    const { calendar } = schedule
    civilDate(calendar.validFrom)
    civilDate(calendar.validTo)
    if (calendar.timeZone !== timeZone || calendar.serviceProfile !== 'residential-curbside'
      || calendar.validFrom > calendar.validTo) throw new RangeError('Invalid residential collection calendar.')
    for (const event of calendar.events) {
      civilDate(event.date)
      if (event.date < calendar.validFrom || event.date > calendar.validTo) continue
      const due = eligible.filter((bin) => bin.metadata?.serviceAreaId === calendar.id && event.categories.includes(bin.category))
      if (due.length) add(event.date, event.minuteOfDay ?? config.dispatchMinuteOfDay, due.map(({ id }) => id))
    }
  }
  const ordered = [...windows].sort(([a], [b]) => a - b)
    .map(([minute, ids]) => ({ minute, requiredBinIds: [...ids].sort() }))
  const byBin = new Map<string, number[]>()
  for (const { minute, requiredBinIds } of ordered) {
    for (const id of requiredBinIds) {
      const minutes = byBin.get(id) ?? []
      minutes.push(minute)
      byBin.set(id, minutes)
    }
  }
  // Public litter gets one daytime response window between consecutive scheduled shifts.
  const responses: CollectionWindow[] = []
  if (schedule.serviceProfile === 'public-litter') {
    for (let day = 0; day <= config.durationDays + 8; day += 1) {
      const minute = (torontoInstant(dateString(start + day * DAY_MINUTES * minuteMs), RESPONSE_MINUTE_OF_DAY) - zero) / minuteMs
      const next = ordered.find((window) => window.minute > minute)
      if (!next || windows.has(minute)) continue
      responses.push({ minute, requiredBinIds: [], response: { truckId: RESPONSE_TRUCK_ID, untilMinute: next.minute } })
    }
  }
  return { windows: ordered, responses, byBin }
}

function modeledWindows(city: City, config: ScenarioConfig): CollectionWindows | undefined {
  const schedule = config.collectionSchedule ?? city.metadata?.collection
  if (!schedule) return undefined
  let cached = schedules.get(city)
  if (!cached) {
    cached = new WeakMap()
    schedules.set(city, cached)
  }
  let result = cached.get(config)
  if (!result) {
    result = buildWindows(city, config, schedule)
    cached.set(config, result)
  }
  return result
}

export function nextCollectionWindow(city: City, config: ScenarioConfig, after: number): CollectionWindow | undefined {
  const calendar = modeledWindows(city, config)
  if (calendar) return calendar.windows.find(({ minute }) => minute > after)
  const { dispatchMinuteOfDay } = config
  const minute = Math.max(0, Math.floor((after - dispatchMinuteOfDay) / DAY_MINUTES) + 1) * DAY_MINUTES + dispatchMinuteOfDay
  return { minute }
}

/** The next dispatch of any kind: a scheduled collection window or a daytime response window. */
export function nextDispatchWindow(city: City, config: ScenarioConfig, after: number): CollectionWindow | undefined {
  const scheduled = nextCollectionWindow(city, config, after)
  const response = modeledWindows(city, config)?.responses.find(({ minute }) => minute > after)
  return response && (!scheduled || response.minute < scheduled.minute) ? response : scheduled
}

export function minutesUntilCollection(city: City, config: ScenarioConfig, minute: number, binId: string): number | null {
  const calendar = modeledWindows(city, config)
  const next = calendar ? calendar.byBin.get(binId)?.find((time) => time > minute)
    : nextCollectionWindow(city, config, minute)?.minute
  return next === undefined ? null : next - minute
}

export function comparisonEndMinute(city: City, config: ScenarioConfig): number {
  const end = config.durationDays * DAY_MINUTES
  const calendar = modeledWindows(city, config)
  const last = calendar ? calendar.windows.filter(({ minute }) => minute < end).at(-1)?.minute
    : end - DAY_MINUTES + config.dispatchMinuteOfDay
  return last === undefined ? end : Math.max(end, last + config.assumptions.maxRouteMinutes)
}
