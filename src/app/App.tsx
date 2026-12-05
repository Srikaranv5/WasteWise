import { lazy, Suspense, useEffect, useState } from 'react'
import { LazyMotion, MotionConfig, domAnimation } from 'motion/react'
import { ArrowRight, CircleAlert, LoaderCircle, X } from 'lucide-react'
import { useStore } from 'zustand'
import * as engine from '../engine'
import { TORONTO_DEMAND, TORONTO_EVENT } from '../domain/config'
import type { GeographicCity } from '../domain/model'
import { EMPTY_CITY_FILTERS, type Page } from '../domain/views'
import { ErrorBoundary } from '../components/ErrorBoundary'
import { bindClock, createOperationsStore, dispatchEndMinute } from '../state/operations'
import { loadTorontoCity } from '../state/cityDatasets'
import AppShell, { NAVIGATION } from './AppShell'

const VIEWS = {
  overview: () => import('../features/overview/Overview'),
  twin: () => import('../features/city2d/CityWorkspace'),
  routes: () => import('../features/routes/Routes'),
  comparison: () => import('../features/comparison/Comparison'),
  settings: () => import('../features/settings/Settings'),
  scene: () => import('../features/city3d/CityScene'),
} as const
const Overview = lazy(VIEWS.overview)
const CityWorkspace = lazy(VIEWS.twin)
const Routes = lazy(VIEWS.routes)
const Comparison = lazy(VIEWS.comparison)
const Settings = lazy(VIEWS.settings)
// Fetch every workspace after the first page settles so later navigation, including the demo, never waits.
const PRELOAD_DELAY_MS = 1_200

const DEMO = [
  { text: 'Start with the city’s current bin levels, alerts, and fleet status.', next: 'Open the digital twin' },
  { text: 'Orbit the city and inspect a bin to see its volume and forecast.', next: 'Announce the Riverside event' },
  { text: 'The modeled Riverside event raises demand at documented public receptacles.', next: 'Preview adaptive routes' },
  { text: 'Review the proposed truck assignments and capacity reservations.', next: 'Replay a completed shift' },
  { text: 'Follow a truck on recorded road segments and watch it pause at a service stop.', next: 'Compare both strategies' },
  { text: 'Read the estimated emissions and costs alongside overflow and service quality.', next: 'Finish demo' },
] as const

const CITY_TOUR = [
  {text:'Explore the morning traffic on Toronto streets.',next:'Inspect a street bin'},
  {text:'Read this bin’s simulated fill, remaining capacity and forecast.',next:'Plan the collection'},
  {text:'Review the adaptive fleet assignments.',next:'Follow a scheduled truck'},
  {text:'This recorded truck is approaching its first collection. Watch its street receptacle.',next:'Watch collection'},
  {text:'The recorded pickup updates the bin’s fill. Scrub the replay to inspect the stop.',next:'Compare outcomes'},
  {text:'Compare both policies using identical demand.',next:'Finish tour'},
] as const

function currentPage(): Page {
  return NAVIGATION.find(({ page }) => '#' + page === location.hash)?.page ?? 'twin'
}

type Startup = { readonly city: GeographicCity } | { readonly error: string } | null

/** Loads the bundled Toronto dataset, then starts the simulation on it. */
export default function App() {
  const [startup, setStartup] = useState<Startup>(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let active = true
    loadTorontoCity().then(
      (city) => { if (active) setStartup({ city }) },
      (error: unknown) => { if (active) setStartup({ error: error instanceof Error ? error.message : String(error) }) },
    )
    return () => { active = false }
  }, [attempt])

  if (startup && 'city' in startup) return <Workspace city={startup.city} />
  return <main className="startup-screen" aria-label="WasteWise">
    {startup ? <div className="view-message" role="alert">
      <CircleAlert size={22} aria-hidden="true" />
      <h2>The Toronto map could not load</h2>
      <p>{startup.error}</p>
      <button className="app-button" onClick={() => { setStartup(null); setAttempt((count) => count + 1) }}>Try again</button>
    </div> : <div className="view-message" role="status"><LoaderCircle size={22} aria-hidden="true" />Loading the Toronto map…</div>}
  </main>
}

function Workspace({ city }: { readonly city: GeographicCity }) {
  const [store] = useState(() => createOperationsStore(engine, city))
  const state = useStore(store)
  const [openingPreview, setOpeningPreview] = useState(() => !location.hash)
  const [page, setPage] = useState(currentPage)
  const [workspacesReady, setWorkspacesReady] = useState(false)

  useEffect(() => bindClock(store), [store])
  useEffect(() => {
    let active = true
    const timer = setTimeout(() => {
      void Promise.all(Object.values(VIEWS).map((load) => load())).then(() => {
        if (active) setWorkspacesReady(true)
      }).catch(() => undefined)
    }, PRELOAD_DELAY_MS)
    return () => { active = false; clearTimeout(timer) }
  }, [])
  useEffect(() => {
    const onHashChange = () => {
      const next = currentPage()
      if (next !== 'twin') store.getState().updateReplay({ playing: false })
      setPage(next)
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [store])

  function navigate(next: Page) {
    setOpeningPreview(false)
    if (next !== 'twin') store.getState().updateReplay({ playing: false })
    if (location.hash !== '#' + next) history.pushState(null, '', '#' + next)
    setPage(next)
  }

  function inspectBin(id: string) {
    state.selectBin(id)
    state.updateFilters(EMPTY_CITY_FILTERS)
    navigate('twin')
  }

  const [cityTour, setCityTour] = useState(false)

  function startCityTour() {
    setCityTour(true)
    state.startDemo()
    state.advanceTo(9 * 60)
    state.play()
    navigate('twin')
  }

  function advanceTour(step: number) {
    state.setDemoStep(step === CITY_TOUR.length - 1 ? null : step + 1)
    if (step === 0) {
      // Start inspection at the same observation time on every run.
      state.startDemo()
      state.setDemoStep(1)
      state.advanceTo(600)
      const sample = store.getState()
      const bin = sample.city.bins.find((item) => sample.forecasts[item.id]?.eligible) ?? sample.city.bins[0]
      inspectBin(bin.id)
    } else if (step === 1) {
      state.previewRoutes()
      navigate('routes')
    } else if (step === 2) {
      state.advanceTo(dispatchEndMinute(state.run.config, state.city))
      const { run } = store.getState()
      const timeline = run.timelines.find((item) => item.route.stops.length && run.completedRouteIds.includes(item.id))
      if (timeline) {
        const stop = timeline.route.stops[0]
        state.startReplay(timeline)
        state.selectBin(stop.binId)
        state.updateReplay({ minute: Math.max(timeline.startMinute, stop.arrivalMinute - 2), playing: false })
      }
      navigate('twin')
    } else if (step === 3) {
      state.updateReplay({ playing: true })
    } else if (step === 4) {
      state.clearReplay()
      state.runComparison()
      navigate('comparison')
    } else {
      setCityTour(false)
    }
  }

  function startDemo() {
    setCityTour(false)
    state.startDemo()
    navigate('overview')
  }

  function advanceDemo(step: number) {
    if (step === DEMO.length - 1) {
      state.setDemoStep(null)
      return
    }
    state.setDemoStep(step + 1)
    if (step === 0) {
      const bin = state.city.bins.find((bin) => state.forecasts[bin.id]?.eligible)
      if (bin) inspectBin(bin.id)
      else navigate('twin')
    } else if (step === 1) {
      state.configureScenario('event')
      const updated = store.getState()
      const eventBins = updated.city.bins.filter((bin) => bin.districtId === TORONTO_EVENT.districtId)
      const mostUrgent = eventBins.reduce((best, bin) => {
        const eta = updated.forecasts[bin.id]?.etaFullHours ?? Number.MAX_VALUE
        const bestEta = updated.forecasts[best.id]?.etaFullHours ?? Number.MAX_VALUE
        return eta < bestEta ? bin : best
      }, eventBins[0])
      if (mostUrgent) inspectBin(mostUrgent.id)
    } else if (step === 2) {
      state.previewRoutes()
      navigate('routes')
    } else if (step === 3) {
      state.pause()
      state.advanceTo(dispatchEndMinute(state.run.config, state.city))
      const { run } = store.getState()
      const timeline = run.timelines.find((item) => run.completedRouteIds.includes(item.id))
      if (timeline) state.startReplay(timeline)
      navigate('twin')
    } else {
      state.clearReplay()
      navigate('comparison')
      state.runComparison()
    }
  }

  function toggleLive() {
    setOpeningPreview(false)
    if (state.playing) state.pause()
    else state.play()
  }

  const view = { city: state.city, run: state.run, forecasts: state.forecasts, metrics: state.metrics }
  const demo = state.demoStep === null ? undefined : (cityTour?CITY_TOUR:DEMO)[state.demoStep]
  const contents = {
    overview: <Overview {...view} comparison={state.comparison} onInspectBin={inspectBin} onNavigate={navigate} />,
    twin: <CityWorkspace {...view} mode={state.preferences.mode} setMode={state.setMode} filters={state.filters}
      updateFilters={state.updateFilters} selectedBinId={state.selectedBinId} selectBin={state.selectBin}
      selectedTruckId={state.selectedTruckId} selectTruck={state.selectTruck} plan={state.plan ?? state.run.plans.at(-1) ?? null}
      replay={state.replay} startReplay={state.startReplay} updateReplay={state.updateReplay}
      tape={state.tape} openingPreview={openingPreview} toggleLive={toggleLive} onOpenRoutes={()=>navigate('routes')} changeSpeed={state.setSpeed}
      startCityTour={startCityTour} tourStep={cityTour?state.demoStep:null} clearReplay={state.clearReplay} livePlaying={state.playing} liveSpeed={state.preferences.speed} />,
    routes: <Routes {...view} policy={state.previewPolicy} setPolicy={state.setPreviewPolicy}
      plan={state.plan ?? state.run.plans.at(-1) ?? null} previewRoutes={state.previewRoutes} selectedTruckId={state.selectedTruckId}
      selectTruck={state.selectTruck} onInspectBin={inspectBin} onOpenMap={() => navigate('twin')}
      startReplay={(timeline) => { state.startReplay(timeline); navigate('twin') }} />,
    comparison: <Comparison city={state.city} config={state.comparisonConfig} configure={state.configureComparison}
      result={state.comparison} running={state.comparing} runComparison={state.runComparison} />,
    settings: <Settings city={state.city} dispatchMinuteOfDay={state.run.config.dispatchMinuteOfDay}
      updateDispatchMinute={state.updateDispatchMinute} assumptions={state.preferences.assumptions} updateAssumptions={state.updateAssumptions}
      demandAssumptions={state.run.config.demandAssumptions ?? TORONTO_DEMAND} updateDemandAssumptions={state.updateDemandAssumptions}
      error={state.settingsError} />,
  }
  return <MotionConfig reducedMotion="user"><LazyMotion features={domAnimation} strict>
    <AppShell page={page} navigate={navigate} cityName={state.city.name} minute={state.run.snapshot.minute} metadata={state.city.metadata}
      scenario={state.preferences.scenario} scenarioChanged={state.configureScenario}
      livePolicy={state.preferences.livePolicy} policyChanged={state.setLivePolicy}
      playing={state.playing} speed={state.preferences.speed} hasEnded={state.run.snapshot.minute >= state.tape.endMinute}
      togglePlaying={toggleLive} changeSpeed={state.setSpeed} step={() => { setOpeningPreview(false); state.step() }}
      reset={state.demoStep === null ? () => { setOpeningPreview(false); state.reset() } : cityTour ? startCityTour : startDemo} startDemo={startDemo}>
      {state.error && <div className="app-error" role="alert"><CircleAlert size={16} />{state.error}
        <button className="icon-button" aria-label="Dismiss error" onClick={state.clearError}><X size={16} /></button></div>}
      {demo && state.demoStep !== null && <section aria-label="Demo guide" className="demo-guide">
        <strong>Demo guide</strong>
        <span className="demo-step">Step {state.demoStep + 1} of {DEMO.length}</span>
        <p aria-live="polite">{demo.text}</p>
        <button className="app-button" onClick={() => { if (state.demoStep !== null) (cityTour?advanceTour:advanceDemo)(state.demoStep) }}>
          {demo.next}<ArrowRight size={15} aria-hidden="true" />
        </button>
        <button className="icon-button" aria-label="Close demo guide" onClick={() => state.setDemoStep(null)}><X size={16} /></button>
      </section>}
      <ErrorBoundary key={state.city.id + page}>
        <Suspense fallback={<div className="view-message" role="status"><LoaderCircle size={22} />Loading workspace…</div>}>
          <div key={page} data-workspaces-ready={workspacesReady ? 'true' : undefined}>
            {contents[page]}
          </div>
        </Suspense>
      </ErrorBoundary>
    </AppShell>
  </LazyMotion></MotionConfig>
}
