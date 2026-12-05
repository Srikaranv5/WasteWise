import { lazy, Suspense, useEffect, useState } from 'react'
import { LazyMotion, MotionConfig, domAnimation, m } from 'motion/react'
import { ArrowRight, CircleAlert, LoaderCircle, X } from 'lucide-react'
import { useStore } from 'zustand'
import * as engine from '../engine'
import { cityDemandEvent } from '../domain/config'
import type { DatasetId } from '../domain/datasets'
import { EMPTY_CITY_FILTERS, type Page } from '../domain/views'
import { ErrorBoundary } from '../components/ErrorBoundary'
import { bindClock, createOperationsStore, dispatchEndMinute } from '../state/operations'
import { knownDataset, loadGeographicCity } from '../state/cityDatasets'
import { restoreDataset } from '../state/persistence'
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
  { text: 'Orbit the city and inspect a bin to see its volume and forecast.', next: 'Announce the festival' },
  { text: 'The announced festival changes collection priorities in the park district.', next: 'Preview adaptive routes' },
  { text: 'Review the proposed truck assignments and capacity reservations.', next: 'Replay a completed shift' },
  { text: 'Follow a truck on recorded road segments and watch it pause at a service stop.', next: 'Compare both strategies' },
  { text: 'Read the estimated emissions and costs alongside overflow and service quality.', next: 'Finish demo' },
] as const

function currentPage(): Page {
  return NAVIGATION.find(({ page }) => '#' + page === location.hash)?.page ?? 'overview'
}

export default function App() {
  const [store] = useState(() => createOperationsStore(engine, undefined, loadGeographicCity))
  const state = useStore(store)
  const [page, setPage] = useState(currentPage)
  const [workspacesReady, setWorkspacesReady] = useState(false)

  useEffect(() => bindClock(store), [store])
  useEffect(() => {
    const city = new URLSearchParams(location.search).get('city')
    const target = knownDataset(city) ? city : restoreDataset(() => localStorage)
    if (target !== 'harbor') void store.getState().switchDataset(target)
  }, [store])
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
    if (next !== 'twin') store.getState().updateReplay({ playing: false })
    if (location.hash !== '#' + next) history.pushState(null, '', '#' + next)
    setPage(next)
  }

  function inspectBin(id: string) {
    state.selectBin(id)
    state.updateFilters(EMPTY_CITY_FILTERS)
    navigate('twin')
  }

  function switchDataset(id: DatasetId) {
    const url = new URL(location.href)
    url.searchParams.delete('city')
    history.replaceState(null, '', url)
    void state.switchDataset(id)
  }

  function startDemo() {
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
      state.configureScenario('festival')
      const updated = store.getState()
      const parkBins = updated.city.bins.filter((bin) => bin.districtId === cityDemandEvent(updated.city).districtId)
      const mostUrgent = parkBins.reduce((best, bin) => {
        const eta = updated.forecasts[bin.id]?.etaFullHours ?? Number.MAX_VALUE
        const bestEta = updated.forecasts[best.id]?.etaFullHours ?? Number.MAX_VALUE
        return eta < bestEta ? bin : best
      }, parkBins[0])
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

  const view = { city: state.city, run: state.run, forecasts: state.forecasts, metrics: state.metrics }
  const demo = state.demoStep === null ? undefined : DEMO[state.demoStep]
  const toronto = state.dataset === 'toronto'
  const demoText = toronto && state.demoStep === 2
    ? 'The modeled Riverside event raises demand at documented public receptacles.' : demo?.text
  const contents = {
    overview: <Overview {...view} comparison={state.comparison} onInspectBin={inspectBin} onNavigate={navigate} />,
    twin: <CityWorkspace {...view} mode={state.preferences.mode} setMode={state.setMode} filters={state.filters}
      updateFilters={state.updateFilters} selectedBinId={state.selectedBinId} selectBin={state.selectBin}
      selectedTruckId={state.selectedTruckId} selectTruck={state.selectTruck} plan={state.plan ?? state.run.plans.at(-1) ?? null}
      replay={state.replay} startReplay={state.startReplay} updateReplay={state.updateReplay}
      clearReplay={state.clearReplay} livePlaying={state.playing} liveSpeed={state.preferences.speed} />,
    routes: <Routes {...view} policy={state.previewPolicy} setPolicy={state.setPreviewPolicy}
      plan={state.plan} previewRoutes={state.previewRoutes} selectedTruckId={state.selectedTruckId}
      selectTruck={state.selectTruck} onInspectBin={inspectBin} onOpenMap={() => navigate('twin')}
      startReplay={(timeline) => { state.startReplay(timeline); navigate('twin') }} />,
    comparison: <Comparison city={state.city} config={state.comparisonConfig} configure={state.configureComparison}
      result={state.comparison} running={state.comparing} runComparison={state.runComparison} />,
    settings: <Settings city={state.city} dispatchMinuteOfDay={state.run.config.dispatchMinuteOfDay}
      updateDispatchMinute={state.updateDispatchMinute} assumptions={state.preferences.assumptions} updateAssumptions={state.updateAssumptions}
      demandAssumptions={state.run.config.demandAssumptions} updateDemandAssumptions={state.updateDemandAssumptions}
      error={state.settingsError} />,
  }
  return <MotionConfig reducedMotion="user"><LazyMotion features={domAnimation} strict>
    <AppShell page={page} navigate={navigate} cityName={state.city.name} minute={state.run.snapshot.minute}
      dataset={state.dataset} datasetLoading={state.datasetLoading} metadata={state.city.metadata} switchDataset={switchDataset}
      scenario={state.preferences.scenario} scenarioChanged={state.configureScenario}
      livePolicy={state.preferences.livePolicy} policyChanged={state.setLivePolicy}
      playing={state.playing} speed={state.preferences.speed} hasEnded={state.run.snapshot.minute >= state.tape.endMinute}
      togglePlaying={state.playing ? state.pause : state.play} changeSpeed={state.setSpeed} step={state.step}
      reset={state.demoStep === null ? state.reset : startDemo} startDemo={startDemo}>
      {state.error && <div className="app-error" role="alert"><CircleAlert size={16} />{state.error}
        {state.error.startsWith('Toronto could not load') && <button className="app-button" onClick={() => switchDataset('harbor')}>Use Harbor City</button>}
        <button className="icon-button" aria-label="Dismiss error" onClick={state.clearError}><X size={16} /></button></div>}
      {state.datasetLoading && <div className="view-message" role="status"><LoaderCircle size={16} />Loading local city dataset…</div>}
      {demo && state.demoStep !== null && <section aria-label="Demo guide" className="demo-guide">
        <strong>Demo guide</strong>
        <span className="demo-step">Step {state.demoStep + 1} of {DEMO.length}</span>
        <p aria-live="polite">{demoText}</p>
        <button className="app-button" onClick={() => { if (state.demoStep !== null) advanceDemo(state.demoStep) }}>
          {toronto && state.demoStep === 1 ? 'Announce the Riverside event' : demo.next}<ArrowRight size={15} aria-hidden="true" />
        </button>
        <button className="icon-button" aria-label="Close demo guide" onClick={() => state.setDemoStep(null)}><X size={16} /></button>
      </section>}
      <ErrorBoundary key={state.city.id + page}>
        <Suspense fallback={<div className="view-message" role="status"><LoaderCircle size={22} />Loading workspace…</div>}>
          <m.div key={page} data-workspaces-ready={workspacesReady ? 'true' : undefined}
            initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .18 }}>
            {contents[page]}
          </m.div>
        </Suspense>
      </ErrorBoundary>
    </AppShell>
  </LazyMotion></MotionConfig>
}
