import { DAY_MINUTES, fleet } from '../../domain/config'
import type {
  BinLedger, BinState, City, DemandHour, DemandTape, Policy, RoutePlan, RouteTimeline, RunTotals, ScenarioConfig,
  SeriesPoint, SimulationEvent, SimulationRun, SimulationSnapshot, TruckSpec, TruckState,
} from '../../domain/model'
import { validAssumptions, validDemandAssumptions } from '../../domain/validation'
import { forecastBins, observeRate } from '../forecast/forecast'
import { seriesPoint } from '../metrics/metrics'
import { planRoutes } from '../routing/optimization'
import { roadGraph } from '../routing/roads'
import { announcedMultiplier, configuredRate } from '../world/demand'
import { createRandom } from '../world/random'
import { nextDispatchWindow } from './calendar'
import { buildTimeline, compareTasks, routeTasks, type RouteTask } from './timeline'

type MutableTotals = { -readonly [Key in keyof RunTotals]: RunTotals[Key] }

interface RunDraft {
  readonly bins: Record<string, BinState>
  readonly trucks: Record<string, TruckState>
  readonly totals: MutableTotals
  readonly ledger: Record<string, BinLedger>
  readonly events: SimulationEvent[]
  readonly plans: RoutePlan[]
  readonly timelines: RouteTimeline[]
  readonly completedRouteIds: string[]
  readonly series: SeriesPoint[]
}

function validateScenario(config: ScenarioConfig) {
  if (!Number.isSafeInteger(config.durationDays) || config.durationDays < 1
    || !Number.isSafeInteger(config.demandSeed)
    || !Number.isInteger(config.dispatchMinuteOfDay) || config.dispatchMinuteOfDay < 0 || config.dispatchMinuteOfDay >= DAY_MINUTES
    || !Number.isFinite(config.forecastHorizonHours) || config.forecastHorizonHours <= 0
    || !Number.isFinite(config.collectionThreshold) || config.collectionThreshold <= 0 || config.collectionThreshold > 1
    || !validAssumptions(config.assumptions)
    || (config.demandAssumptions && !validDemandAssumptions(config.demandAssumptions))) {
    throw new RangeError('Invalid scenario duration, dispatch time, forecast settings, or operating assumptions.')
  }
  for (const event of config.events) {
    if (!Number.isFinite(event.startMinute) || !Number.isFinite(event.endMinute) || event.startMinute < 0
      || event.endMinute <= event.startMinute || !Number.isFinite(event.multiplier) || event.multiplier <= 0) {
      throw new RangeError(`Invalid demand event ${event.id}.`)
    }
  }
}

export function createRun(city: City, config: ScenarioConfig, policy: Policy): SimulationRun {
  validateScenario(config)
  const graph = roadGraph(city)
  const random = createRandom(city.seed, 0x1cb92587)
  const bins: Record<string, BinState> = {}
  const binLedger: Record<string, BinLedger> = {}
  let initialStoredL = 0
  for (const bin of city.bins) {
    if (bins[bin.id] || !Number.isFinite(bin.capacityL) || bin.capacityL <= 0
      || !Number.isFinite(bin.baseRateLPerHour) || bin.baseRateLPerHour < 0) {
      throw new Error(`Invalid bin ID, capacity, or base rate at ${bin.id}.`)
    }
    if (!graph.supportsDepotRoundTrip(bin.nodeId)) throw new Error(`No directed depot round trip for ${bin.id}.`)
    const startingFraction = random() < 0.19 ? 0.85 + random() * 0.14 : 0.10 + random() * 0.74
    const fillL = bin.capacityL * Math.min(1, startingFraction * (config.demandAssumptions?.startingFillScale ?? 1))
    bins[bin.id] = { binId: bin.id, fillL, observedRateLPerHour: null, lastCollectionMinute: null }
    binLedger[bin.id] = { initialL: fillL, generatedL: 0, collectedL: 0, overflowL: 0 }
    initialStoredL += fillL
  }
  const trucks = Object.fromEntries(fleet(config.assumptions).map(({ id }) => [id, {
    truckId: id, nodeId: city.depotNodeId, routeId: null, loadL: 0, status: 'idle',
  } satisfies TruckState]))
  const snapshot = {
    minute: 0, bins, trucks, totals: {
      initialStoredL, generatedL: 0, collectedL: 0, overflowL: 0, overflowBinHours: 0,
      distanceKm: 0, operatingMinutes: 0, stops: 0,
      ...((config.collectionSchedule ?? city.metadata?.collection) && { missedService: 0, unassignedUrgent: 0 }),
    },
  }
  return {
    city, config, policy, snapshot, binLedger, events: [], plans: [], timelines: [], completedRouteIds: [],
    series: [seriesPoint({ city, config, snapshot })],
  }
}

function demand(draft: RunDraft, city: City, config: ScenarioConfig, hour: DemandHour) {
  if (hour.volumesL.length !== city.bins.length) throw new Error('Demand tape bin count differs from the city.')
  let generatedL = 0
  const overflows: SimulationEvent[] = []
  for (const [index, bin] of city.bins.entries()) {
    const volumeL = hour.volumesL[index]
    if (!Number.isFinite(volumeL) || volumeL < 0) throw new Error(`Invalid demand for ${bin.id}.`)
    const state = draft.bins[bin.id]
    const { fillL } = state
    const acceptedL = Math.min(volumeL, Math.max(0, bin.capacityL - fillL))
    const overflowL = volumeL - acceptedL
    const multiplier = announcedMultiplier(config, bin.districtId, hour.minute - 30)
    const observedRateLPerHour = observeRate(
      state.observedRateLPerHour, configuredRate(config, bin), acceptedL / multiplier, overflowL > 0,
    )
    draft.bins[bin.id] = { ...state, fillL: Math.min(bin.capacityL, fillL + acceptedL), observedRateLPerHour }
    const ledger = draft.ledger[bin.id]
    draft.ledger[bin.id] = { ...ledger, generatedL: ledger.generatedL + volumeL, overflowL: ledger.overflowL + overflowL }
    generatedL += volumeL
    if (overflowL > 0) {
      draft.totals.overflowL += overflowL
      // Each rejected hourly deposit contributes one observed overflow-bin-hour.
      draft.totals.overflowBinHours += 1
      overflows.push({ type: 'overflow', minute: hour.minute, binId: bin.id, volumeL: overflowL })
    }
  }
  draft.totals.generatedL += generatedL
  draft.events.push({ type: 'demand', minute: hour.minute, generatedL }, ...overflows)
}

function applyTask(draft: RunDraft, city: City, task: RouteTask, spec: TruckSpec) {
  const { minute, truckId } = task
  const truck = draft.trucks[truckId]
  switch (task.type) {
    case 'travel': {
      const { fromNodeId, toNodeId, startMinute, endMinute } = task.segment
      const distanceKm = roadGraph(city).edgeDistance(fromNodeId, toNodeId)
      draft.trucks[truckId] = { ...truck, nodeId: toNodeId, status: 'travel' }
      draft.totals.distanceKm += distanceKm
      draft.totals.operatingMinutes += endMinute - startMinute
      draft.events.push({ type: 'travel', minute, truckId, nodeId: toNodeId, distanceKm })
      break
    }
    case 'arrival': {
      const { binId, nodeId } = task.stop
      const state = draft.bins[binId]
      const ledger = draft.ledger[binId]
      const collectedL = Math.min(state.fillL, Math.max(0, spec.capacityL - truck.loadL))
      draft.bins[binId] = { ...state, fillL: state.fillL - collectedL, lastCollectionMinute: minute }
      draft.ledger[binId] = { ...ledger, collectedL: ledger.collectedL + collectedL }
      draft.trucks[truckId] = { ...truck, nodeId, status: 'service', loadL: truck.loadL + collectedL }
      draft.totals.collectedL += collectedL
      draft.events.push({ type: 'arrival', minute, truckId, binId }, { type: 'collection', minute, truckId, binId, collectedL })
      break
    }
    case 'service':
      draft.trucks[truckId] = { ...truck, status: 'travel' }
      draft.totals.stops += 1
      draft.totals.operatingMinutes += task.stop.serviceMinutes
      draft.events.push({ type: 'service', minute, truckId, binId: task.stop.binId })
      break
    case 'depot':
      draft.trucks[truckId] = { ...truck, nodeId: city.depotNodeId }
      draft.events.push({ type: 'depot', minute, truckId })
      break
    case 'complete':
      draft.trucks[truckId] = { ...truck, status: 'idle', routeId: null, loadL: 0 }
      draft.completedRouteIds.push(task.routeId)
      draft.events.push({ type: 'complete', minute, truckId, routeId: task.routeId })
      break
  }
}

function asSnapshot(draft: RunDraft, minute: number): SimulationSnapshot {
  return { minute, bins: draft.bins, trucks: draft.trucks, totals: draft.totals }
}

export function advanceRun(run: SimulationRun, targetMinute: number, demandTape: DemandTape): SimulationRun {
  const { city, config, policy } = run
  const currentMinute = run.snapshot.minute
  if (!Number.isFinite(targetMinute) || targetMinute < currentMinute) throw new RangeError('Time must move forwards.')
  if (demandTape.cityId !== city.id || demandTape.demandSeed !== config.demandSeed) {
    throw new Error('Demand tape identity differs from the run.')
  }
  const target = Math.floor(targetMinute)
  if (target === currentMinute) return run
  const demandEndMinute = config.durationDays * DAY_MINUTES
  if (demandTape.endMinute < Math.min(target, demandEndMinute)) throw new RangeError('Demand tape ends before the requested time.')
  const draft: RunDraft = {
    bins: { ...run.snapshot.bins }, trucks: { ...run.snapshot.trucks }, totals: { ...run.snapshot.totals },
    ledger: { ...run.binLedger }, events: [...run.events], plans: [...run.plans], timelines: [...run.timelines],
    completedRouteIds: [...run.completedRouteIds], series: [...run.series],
  }
  const specifications = new Map(fleet(config.assumptions).map((truck) => [truck.id, truck]))
  const activeIds = new Set(Object.values(draft.trucks).map(({ routeId }) => routeId))
  let queue = run.timelines.filter(({ id }) => activeIds.has(id))
    .flatMap(routeTasks).filter(({ minute }) => minute > currentMinute).sort(compareTasks)
  let nextTask = 0
  const processTasks = (minute: number) => {
    while (queue[nextTask]?.minute === minute) {
      const task = queue[nextTask]
      const spec = specifications.get(task.truckId)
      if (!spec) throw new Error(`No fleet specification for ${task.truckId}.`)
      applyTask(draft, city, task, spec)
      nextTask += 1
    }
  }
  let demandMinute = (Math.floor(currentMinute / 60) + 1) * 60
  let window = nextDispatchWindow(city, config, currentMinute === 0 && draft.plans.length === 0 ? -1 : currentMinute)
  const deadline = (dispatch: number) => dispatch + config.assumptions.maxRouteMinutes
  const requirements = draft.plans.filter((plan) => plan.requiredBinIds?.length && deadline(plan.dispatchMinute) > currentMinute)
  let nextDeadline = 0
  for (;;) {
    const dispatchMinute = window?.minute ?? Infinity
    const pending = requirements[nextDeadline]
    const due = pending ? deadline(pending.dispatchMinute) : Infinity
    const minute = Math.min(
      demandMinute <= demandEndMinute ? demandMinute : Infinity,
      dispatchMinute < demandEndMinute ? dispatchMinute : Infinity,
      due,
      queue[nextTask]?.minute ?? Infinity,
    )
    if (minute > target) break
    const hourlyObservation = minute === demandMinute && minute <= demandEndMinute
    if (hourlyObservation) {
      const hour = demandTape.hours[demandMinute / 60 - 1]
      if (hour?.minute !== minute) throw new Error(`Missing demand at minute ${minute}.`)
      demand(draft, city, config, hour)
      demandMinute += 60
    }
    processTasks(minute)
    if (pending && minute === due) {
      const completed = new Set(pending.routes.flatMap(({ stops }) => stops
        .filter(({ binId, arrivalMinute }) => arrivalMinute <= due && (draft.bins[binId].lastCollectionMinute ?? -1) >= arrivalMinute)
        .map(({ binId }) => binId)))
      for (const binId of pending.requiredBinIds ?? []) {
        if (completed.has(binId)) continue
        draft.totals.missedService = (draft.totals.missedService ?? 0) + 1
        draft.events.push({ type: 'missed-service', minute, binId, planId: pending.id })
      }
      nextDeadline += 1
    }
    if (window && minute === dispatchMinute && minute < demandEndMinute) {
      const snapshot = asSnapshot(draft, minute)
      const plan = planRoutes(city, snapshot, forecastBins(snapshot, city, config), config, policy, window)
      // A response window with nothing at risk sends no truck and leaves no record.
      if (plan.kind === 'response' && plan.routes.length === 0) {
        window = nextDispatchWindow(city, config, dispatchMinute)
        if (hourlyObservation) draft.series.push(seriesPoint({ city, config, snapshot: asSnapshot(draft, minute) }))
        continue
      }
      draft.plans.push(plan)
      if (plan.requiredBinIds?.length) requirements.push(plan)
      if (plan.unassignedUrgentBinIds) {
        draft.totals.unassignedUrgent = (draft.totals.unassignedUrgent ?? 0) + plan.unassignedUrgentBinIds.length
      }
      draft.events.push({ type: 'dispatch', minute, planId: plan.id, truckCount: plan.routes.length })
      const additions: RouteTask[] = []
      for (const route of plan.routes) {
        const spec = specifications.get(route.truckId)
        if (!spec) throw new Error(`No fleet specification for ${route.truckId}.`)
        const truck = draft.trucks[route.truckId]
        if (truck.status !== 'idle' || truck.routeId !== null) throw new Error('Overlapping truck assignment.')
        const timeline = buildTimeline(city, plan, route, spec)
        draft.timelines.push(timeline)
        draft.trucks[route.truckId] = { ...truck, status: 'travel', routeId: timeline.id }
        additions.push(...routeTasks(timeline))
      }
      queue = [...queue.slice(nextTask), ...additions].sort(compareTasks)
      nextTask = 0
      // Custom cities can place service at the depot with no travel after dispatch.
      processTasks(minute)
      window = nextDispatchWindow(city, config, dispatchMinute)
    }
    if (hourlyObservation) draft.series.push(seriesPoint({ city, config, snapshot: asSnapshot(draft, minute) }))
  }
  return {
    city, config, policy, snapshot: asSnapshot(draft, target), binLedger: draft.ledger, events: draft.events,
    plans: draft.plans, timelines: draft.timelines, completedRouteIds: draft.completedRouteIds, series: draft.series,
  }
}
