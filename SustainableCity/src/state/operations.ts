import { createStore, type StoreApi } from 'zustand/vanilla'
import { cityDemandEvent, DAY_MINUTES, DEFAULT_CITY_SEED, DEFAULT_SCENARIO, TORONTO_DEMAND, TORONTO_DISPATCH_MINUTE, TRUCK_IDS } from '../domain/config'
import type { DatasetId } from '../domain/datasets'
import type {
  City, ComparisonResult, DemandAssumptions, DemandTape, Forecast, OperatingAssumptions, Policy, RoutePlan,
  RouteTimeline, ScenarioConfig, SimulationRun, SimulationSnapshot, SustainabilityMetrics,
} from '../domain/model'
import { validAssumptions, validDemandAssumptions } from '../domain/validation'
import { EMPTY_CITY_FILTERS, type CityFilters, type CityMode, type ReplayState } from '../domain/views'
import { nextCollectionWindow } from '../engine/simulation/calendar'
import type { DatasetLoader } from './cityDatasets'
import {
  DEFAULT_PREFERENCES, restorePreferences, saveDataset, savePreferences, validDispatchMinute, validSpeed,
  type Preferences, type StorageAccess,
} from './persistence'

export interface Engine {
  createCity(seed: number): City
  createDemandTape(city: City, config: ScenarioConfig): DemandTape
  forecastBins(snapshot: SimulationSnapshot, city: City, config: ScenarioConfig): Readonly<Record<string, Forecast>>
  planRoutes(city: City, snapshot: SimulationSnapshot, forecasts: Readonly<Record<string, Forecast>>, config: ScenarioConfig, policy: Policy): RoutePlan
  createRun(city: City, config: ScenarioConfig, policy: Policy): SimulationRun
  advanceRun(run: SimulationRun, targetMinute: number, demandTape: DemandTape): SimulationRun
  runComparison(city: City, config: ScenarioConfig, demandTape: DemandTape): ComparisonResult
  computeMetrics(run: SimulationRun, assumptions: OperatingAssumptions): SustainabilityMetrics
}

export const LIVE_TICK_MS = 500
const LIVE_DURATION_DAYS = 30

function scenarioConfig(city: City, prefs: Preferences, days: number): ScenarioConfig {
  const event = cityDemandEvent(city)
  return {
    ...DEFAULT_SCENARIO, durationDays: days, assumptions: prefs.assumptions,
    ...(city.metadata && { dispatchMinuteOfDay: prefs.dispatchMinuteOfDay ?? TORONTO_DISPATCH_MINUTE,
      collectionSchedule: city.metadata.collection, demandAssumptions: prefs.demandAssumptions ?? TORONTO_DEMAND }),
    ...(prefs.scenario === 'festival' && { name: event.name, events: [event] }),
  }
}

interface Operations {
  readonly preferences: Preferences
  readonly city: City
  readonly dataset: DatasetId
  readonly datasetLoading: DatasetId | null
  readonly run: SimulationRun
  readonly tape: DemandTape
  readonly forecasts: Readonly<Record<string, Forecast>>
  readonly metrics: SustainabilityMetrics
  readonly playing: boolean
  readonly selectedBinId: string | null
  readonly selectedTruckId: string | null
  readonly filters: CityFilters
  readonly previewPolicy: Policy
  readonly plan: RoutePlan | null
  readonly comparisonConfig: ScenarioConfig
  readonly comparison: ComparisonResult | null
  readonly comparing: boolean
  readonly replay: ReplayState | null
  readonly error: string | null
  readonly settingsError: string | null
  readonly demoStep: number | null
  reset(): void
  play(): void
  pause(): void
  step(): void
  tick(): void
  advanceTo(minute: number): void
  setSpeed(speed: number): void
  setMode(mode: CityMode): void
  selectBin(binId: string | null): void
  selectTruck(truckId: string | null): void
  updateFilters(changes: Partial<CityFilters>): void
  configureScenario(scenario: Preferences['scenario']): void
  switchDataset(dataset: DatasetId): Promise<void>
  updateDispatchMinute(minute: number): void
  updateDemandAssumptions(values: DemandAssumptions): void
  setLivePolicy(policy: Policy): void
  setPreviewPolicy(policy: Policy): void
  previewRoutes(): void
  configureComparison(config: ScenarioConfig): void
  runComparison(): void
  startReplay(timeline: RouteTimeline): void
  updateReplay(changes: Partial<Omit<ReplayState, 'timelineId'>>): void
  clearReplay(): void
  updateAssumptions(assumptions: OperatingAssumptions): void
  clearError(): void
  startDemo(): void
  setDemoStep(step: number | null): void
}

export type OperationsStore = StoreApi<Operations>

function message(error: unknown) { return error instanceof Error ? error.message : String(error) }

export function createOperationsStore(engine: Engine, storage: StorageAccess = () => localStorage, loadDataset?: DatasetLoader): OperationsStore {
  const preferences = restorePreferences(storage)
  const city = engine.createCity(DEFAULT_CITY_SEED)
  let datasetTicket = 0
  let comparisonTask: ReturnType<typeof setTimeout> | null = null
  const cancelComparison = () => {
    if (comparisonTask !== null) clearTimeout(comparisonTask)
    comparisonTask = null
  }

  const measurements = (run: SimulationRun) => ({
    forecasts: engine.forecastBins(run.snapshot, run.city, run.config),
    metrics: engine.computeMetrics(run, run.config.assumptions),
  })
  const freshRun = (city: City, preferences: Preferences) => {
    const config = scenarioConfig(city, preferences, LIVE_DURATION_DAYS)
    const run = engine.createRun(city, config, preferences.livePolicy)
    return { run, tape: engine.createDemandTape(city, config), ...measurements(run) }
  }

  const store = createStore<Operations>((set, get) => {
    function resetRun(prefs: Preferences, demoStep = get().demoStep, city = get().city, switching = false) {
      const capacity = (prefs.demandAssumptions ?? TORONTO_DEMAND).binCapacityL
      const environment = city.metadata && city.bins.some((bin) => bin.capacityL !== capacity)
        ? { ...city, bins: city.bins.map((bin) => ({ ...bin, capacityL: capacity })) } : city
      const ready = freshRun(environment, prefs)
      cancelComparison()
      set({
        ...ready, city: environment, dataset: city.metadata?.datasetId ?? 'harbor',
        datasetLoading: switching ? null : get().datasetLoading,
        preferences: prefs, demoStep, playing: false, plan: null, replay: null,
        comparison: null, comparing: false, selectedBinId: null, selectedTruckId: null, filters: EMPTY_CITY_FILTERS,
        previewPolicy: prefs.livePolicy, error: null, settingsError: null,
        comparisonConfig: scenarioConfig(environment, prefs, DEFAULT_SCENARIO.durationDays),
      })
    }

    return {
      city, dataset: 'harbor', datasetLoading: null, preferences, ...freshRun(city, preferences),
      playing: false, filters: EMPTY_CITY_FILTERS, previewPolicy: preferences.livePolicy,
      selectedBinId: null, selectedTruckId: null, plan: null, comparison: null, comparing: false, replay: null,
      error: null, settingsError: null, demoStep: null,
      comparisonConfig: scenarioConfig(city, preferences, DEFAULT_SCENARIO.durationDays),
      reset: () => resetRun(get().preferences),
      play: () => {
        const state = get()
        if (!state.datasetLoading && state.run.snapshot.minute < state.tape.endMinute) set({ playing: true, replay: null, error: null })
      },
      pause: () => set({ playing: false }),
      step: () => {
        get().pause()
        get().advanceTo(get().run.snapshot.minute + 60)
      },
      tick: () => {
        const state = get()
        if (state.playing) state.advanceTo(state.run.snapshot.minute + 30 * state.preferences.speed)
        else if (state.replay?.playing) state.updateReplay({ minute: state.replay.minute + 2.5 * state.replay.speed })
      },
      advanceTo: (minute) => {
        const state = get()
        const target = Math.min(Math.floor(minute), state.tape.endMinute)
        if (state.datasetLoading || !Number.isFinite(target) || target <= state.run.snapshot.minute) return
        try {
          const run = engine.advanceRun(state.run, target, state.tape)
          set({ run, ...measurements(run), plan: null, playing: state.playing && target < state.tape.endMinute })
        } catch (error) {
          set({ playing: false, error: 'Simulation stopped. ' + message(error) })
        }
      },
      setSpeed: (speed) => {
        if (validSpeed(speed)) set({ preferences: { ...get().preferences, speed } })
      },
      setMode: (mode) => set({ preferences: { ...get().preferences, mode } }),
      selectBin: (id) => set({ selectedBinId: id && Object.hasOwn(get().run.snapshot.bins, id) ? id : null }),
      selectTruck: (id) => set({ selectedTruckId: id && TRUCK_IDS.some((truckId) => truckId === id) ? id : null }),
      updateFilters: (changes) => set({ filters: { ...get().filters, ...changes } }),
      configureScenario: (scenario) => {
        if (scenario !== get().preferences.scenario) resetRun({ ...get().preferences, scenario })
      },
      switchDataset: async (dataset) => {
        if (dataset === get().datasetLoading) return
        const ticket = ++datasetTicket
        if (dataset === get().dataset) {
          set({ datasetLoading: null, error: null })
          saveDataset(storage, dataset)
          return
        }
        cancelComparison()
        set({ datasetLoading: dataset, playing: false, replay: null, comparing: false, error: null })
        try {
          if (dataset === 'toronto' && !loadDataset) throw new Error('The bundled Toronto source is unavailable.')
          const nextCity = dataset === 'toronto' ? await loadDataset!(dataset) : engine.createCity(DEFAULT_CITY_SEED)
          if (ticket !== datasetTicket) return
          if ((nextCity.metadata?.datasetId ?? 'harbor') !== dataset) throw new Error('The bundled dataset identifier did not match.')
          resetRun(restorePreferences(storage, dataset), null, nextCity, true)
          saveDataset(storage, dataset)
        } catch (error) {
          if (ticket !== datasetTicket) return
          saveDataset(storage, get().dataset)
          set({ datasetLoading: null, error: 'Toronto could not load. You can continue in Harbor City. ' + message(error) })
        }
      },
      updateDispatchMinute: (minute) => {
        const state = get()
        if (state.dataset !== 'toronto' || !validDispatchMinute(minute)) return
        resetRun({ ...state.preferences, dispatchMinuteOfDay: minute })
      },
      updateDemandAssumptions: (values) => {
        const state = get()
        if (state.dataset === 'toronto' && validDemandAssumptions(values)) {
          resetRun({ ...state.preferences, demandAssumptions: { ...values } })
        }
      },
      setLivePolicy: (livePolicy) => {
        if (livePolicy !== get().preferences.livePolicy) resetRun({ ...get().preferences, livePolicy })
      },
      setPreviewPolicy: (previewPolicy) => set({ previewPolicy, plan: null }),
      previewRoutes: () => {
        const state = get()
        if (state.datasetLoading) return
        try {
          set({ plan: engine.planRoutes(state.city, state.run.snapshot, state.forecasts, state.run.config, state.previewPolicy), error: null })
        } catch (error) {
          set({ plan: null, error: 'Route preview failed. ' + message(error) })
        }
      },
      configureComparison: (config) => {
        if (!Number.isInteger(config.durationDays) || config.durationDays < 1 || config.durationDays > 14) return
        cancelComparison()
        const state = get()
        set({ comparisonConfig: { ...config, assumptions: state.preferences.assumptions,
          demandAssumptions: state.run.config.demandAssumptions, collectionSchedule: state.run.config.collectionSchedule },
        comparison: null, comparing: false })
      },
      runComparison: () => {
        if (get().comparing || get().datasetLoading) return
        const { city, comparisonConfig } = get()
        set({ comparing: true, error: null })
        comparisonTask = setTimeout(() => {
          comparisonTask = null
          try {
            const demand = engine.createDemandTape(city, comparisonConfig)
            const comparison = engine.runComparison(city, comparisonConfig, demand)
            set({ comparison, comparing: false })
          } catch (error) {
            set({ comparison: null, comparing: false, error: 'Comparison failed. ' + message(error) })
          }
        }, 32)
      },
      startReplay: (timeline) => {
        const state = get()
        if (!state.run.timelines.includes(timeline) || !state.run.completedRouteIds.includes(timeline.id)) return
        set({
          playing: false, selectedTruckId: timeline.route.truckId,
          replay: { timelineId: timeline.id, minute: timeline.startMinute, speed: 1, playing: true },
        })
      },
      updateReplay: (changes) => {
        const state = get()
        if (!state.replay) return
        const timeline = state.run.timelines.find((timeline) => timeline.id === state.replay?.timelineId)
        if (!timeline) return
        const next = { ...state.replay, ...changes }
        const minute = Number.isFinite(next.minute)
          ? Math.max(timeline.startMinute, Math.min(next.minute, timeline.endMinute)) : state.replay.minute
        if (!Number.isFinite(next.speed) || next.speed <= 0) next.speed = state.replay.speed
        if (minute === timeline.endMinute && next.playing && changes.playing === true && changes.minute === undefined) {
          set({ replay: { ...next, minute: timeline.startMinute } })
        } else {
          set({ replay: { ...next, minute, playing: next.playing && minute < timeline.endMinute } })
        }
      },
      clearReplay: () => set({ replay: null }),
      updateAssumptions: (assumptions) => {
        if (!validAssumptions(assumptions)) {
          set({ settingsError: 'Enter values within the allowed ranges.' })
          return
        }
        resetRun({ ...get().preferences, assumptions: { ...assumptions } })
      },
      clearError: () => set({ error: null }),
      startDemo: () => resetRun(DEFAULT_PREFERENCES, 0),
      setDemoStep: (demoStep) => set({ demoStep }),
    }
  })
  // Persist only the preference fields a user changes outside demo mode. Demo mode runs on default settings,
  // so saving the whole object after a demo would silently overwrite the user's stored choices.
  let stored = preferences
  store.subscribe((state, previous) => {
    if (state.dataset !== previous.dataset) {
      stored = state.preferences
      return
    }
    if (state.preferences === previous.preferences || state.demoStep !== null) return
    const changes: Partial<Record<keyof Preferences, unknown>> = {}
    for (const key of Object.keys(state.preferences) as (keyof Preferences)[]) {
      if (state.preferences[key] !== previous.preferences[key]) changes[key] = state.preferences[key]
    }
    stored = { ...stored, ...changes } as Preferences
    savePreferences(storage, stored, state.dataset)
  })
  return store
}

const clockOwners = new WeakMap<OperationsStore, () => void>()

export function bindClock(store: OperationsStore): () => void {
  if (clockOwners.has(store)) return () => {}
  let interval: ReturnType<typeof setInterval> | null = null
  const sync = () => {
    const state = store.getState()
    const ticking = state.playing || state.replay?.playing
    if (ticking && interval === null) interval = setInterval(() => store.getState().tick(), LIVE_TICK_MS)
    if (!ticking && interval !== null) {
      clearInterval(interval)
      interval = null
    }
  }
  const unsubscribe = store.subscribe(sync)
  const cleanup = () => {
    if (clockOwners.get(store) !== cleanup) return
    unsubscribe()
    if (interval !== null) clearInterval(interval)
    interval = null
    clockOwners.delete(store)
  }
  clockOwners.set(store, cleanup)
  sync()
  return cleanup
}

export function dispatchEndMinute(config: ScenarioConfig, city?: City): number {
  if (city?.metadata) {
    const first = nextCollectionWindow(city, config, -1)
    return (first?.minute ?? 0) + config.assumptions.maxRouteMinutes
  }
  return Math.min(DAY_MINUTES, config.dispatchMinuteOfDay + config.assumptions.maxRouteMinutes)
}
