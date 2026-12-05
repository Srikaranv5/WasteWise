import { lazy, Suspense, useEffect, useState } from 'react'
import { LazyMotion, MotionConfig, domAnimation, m } from 'motion/react'
import { ArrowRight, CircleAlert, LoaderCircle, X } from 'lucide-react'
import { useStore } from 'zustand'
import * as engine from '../engine'
import type { Page } from '../domain/views'
import { ErrorBoundary } from '../components/ErrorBoundary'
import { bindClock, createOperationsStore, dispatchEndMinute } from '../state/operations'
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
  const [store] = useState(() => createOperationsStore(engine))
  const state = useStore(store)
  const [page, setPage] = useState(currentPage)

  useEffect(() => bindClock(store), [store])
  useEffect(() => {
    const timer = setTimeout(() => {
      for (const load of Object.values(VIEWS)) load().catch(() => undefined)
    }, PRELOAD_DELAY_MS)
    return () => clearTimeout(timer)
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
    state.updateFilters({ search: '', district: 'all', category: 'all', fill: 'all' })
    navigate('twin')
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
      const parkBins = updated.city.bins.filter((bin) => bin.districtId === 'recreational')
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
      state.advanceTo(dispatchEndMinute(state.run.config))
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
    comparison: <Comparison config={state.comparisonConfig} configure={state.configureComparison}
      result={state.comparison} running={state.comparing} runComparison={state.runComparison} />,
    settings: <Settings assumptions={state.preferences.assumptions} updateAssumptions={state.updateAssumptions}
      error={state.settingsError} />,
  }
  return <MotionConfig reducedMotion="user"><LazyMotion features={domAnimation} strict>
    <AppShell page={page} navigate={navigate} cityName={state.city.name} minute={state.run.snapshot.minute}
      scenario={state.preferences.scenario} scenarioChanged={state.configureScenario}
      livePolicy={state.preferences.livePolicy} policyChanged={state.setLivePolicy}
      playing={state.playing} speed={state.preferences.speed} hasEnded={state.run.snapshot.minute >= state.tape.endMinute}
      togglePlaying={state.playing ? state.pause : state.play} changeSpeed={state.setSpeed} step={state.step}
      reset={state.demoStep === null ? state.reset : startDemo} startDemo={startDemo}>
      {state.error && <div className="app-error" role="alert"><CircleAlert size={16} />{state.error}
        <button className="icon-button" aria-label="Dismiss error" onClick={state.clearError}><X size={16} /></button></div>}
      {demo && state.demoStep !== null && <section aria-label="Demo guide" className="demo-guide">
        <strong>Demo guide</strong>
        <span className="demo-step">Step {state.demoStep + 1} of {DEMO.length}</span>
        <p aria-live="polite">{demo.text}</p>
        <button className="app-button" onClick={() => { if (state.demoStep !== null) advanceDemo(state.demoStep) }}>
          {demo.next}<ArrowRight size={15} aria-hidden="true" />
        </button>
        <button className="icon-button" aria-label="Close demo guide" onClick={() => state.setDemoStep(null)}><X size={16} /></button>
      </section>}
      <ErrorBoundary key={page}>
        <Suspense fallback={<div className="view-message" role="status"><LoaderCircle size={22} />Loading workspace…</div>}>
          <m.div key={page} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .18 }}>
            {contents[page]}
          </m.div>
        </Suspense>
      </ErrorBoundary>
    </AppShell>
  </LazyMotion></MotionConfig>
}
