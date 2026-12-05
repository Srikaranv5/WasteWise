import { type KeyboardEvent, type MouseEvent, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  Activity, ArrowRight, ChartNoAxesCombined, CircleHelp, Clock3, Database, Gauge, Layers3, Leaf,
  Map, Menu, Pause, Play, RotateCcw, Route, Settings2, SkipForward, X,
} from 'lucide-react'
import type { Policy } from '../domain/model'
import type { CityDatasetMetadata, DatasetId } from '../domain/datasets'
import type { Page } from '../domain/views'
import { DAY_MINUTES } from '../domain/config'
import { torontoClock } from '../engine/simulation/calendar'

export const NAVIGATION = [
  { page: 'overview', title: 'Overview', icon: Gauge },
  { page: 'twin', title: 'Digital Twin', icon: Layers3 },
  { page: 'routes', title: 'Route Optimizer', icon: Route },
  { page: 'comparison', title: 'Strategy Comparison', icon: ChartNoAxesCombined },
  { page: 'settings', title: 'Settings and Methodology', icon: Settings2 },
] as const

export function virtualTime(minute: number) {
  const dayMinute = Math.floor(minute) % DAY_MINUTES
  const hours = String(Math.floor(dayMinute / 60)).padStart(2, '0')
  const minutes = String(dayMinute % 60).padStart(2, '0')
  return { day: Math.floor(minute / DAY_MINUTES) + 1, time: hours + ':' + minutes }
}

interface Props {
  readonly page: Page
  readonly navigate: (page: Page) => void
  readonly cityName: string
  readonly dataset?: DatasetId
  readonly datasetLoading?: DatasetId | null
  readonly metadata?: CityDatasetMetadata
  readonly switchDataset?: (id: DatasetId) => void
  readonly minute: number
  readonly playing: boolean
  readonly speed: number
  readonly scenario: 'standard' | 'festival'
  readonly scenarioChanged: (name: 'standard' | 'festival') => void
  readonly livePolicy: Policy
  readonly policyChanged: (policy: Policy) => void
  readonly hasEnded: boolean
  readonly togglePlaying: () => void
  readonly changeSpeed: (speed: number) => void
  readonly step: () => void
  readonly reset: () => void
  readonly startDemo: () => void
  readonly children: ReactNode
}

export default function AppShell(props: Props) {
  const [menuOpen, setMenuOpen] = useState(false)
  const sidebarRef = useRef<HTMLElement>(null)
  const menuButtonRef = useRef<HTMLButtonElement>(null)
  const mainRef = useRef<HTMLElement>(null)
  const closeFocus = useRef<'menu' | 'main' | null>(null)
  const previousPage = useRef(props.page)
  const { day, time: elapsedTime } = virtualTime(props.minute)
  const local = props.metadata && torontoClock(props.metadata.collection.startDate, props.minute)
  const time = local?.time ?? elapsedTime
  const active = NAVIGATION.find((item) => item.page === props.page)

  useLayoutEffect(() => {
    const pageChanged = previousPage.current !== props.page
    previousPage.current = props.page
    if (menuOpen) {
      sidebarRef.current?.querySelector<HTMLElement>('[aria-current="page"]')?.focus()
      return
    }
    // A new page starts at the top. Focus moves to the page content without scrolling the clock out of view.
    if (pageChanged) {
      document.documentElement.scrollTop = 0
      document.body.scrollTop = 0
    }
    if (pageChanged || closeFocus.current === 'main') mainRef.current?.focus({ preventScroll: true })
    else if (closeFocus.current === 'menu') menuButtonRef.current?.focus()
    closeFocus.current = null
  }, [menuOpen, props.page])

  useEffect(() => {
    if (!menuOpen) return
    const narrowViewport = window.matchMedia('(max-width: 790px)')
    function closeOnDesktop() {
      if (!narrowViewport.matches) setMenuOpen(false)
    }
    narrowViewport.addEventListener('change', closeOnDesktop)
    closeOnDesktop()
    return () => narrowViewport.removeEventListener('change', closeOnDesktop)
  }, [menuOpen])

  function closeMenu(focus: 'menu' | 'main') {
    closeFocus.current = focus
    setMenuOpen(false)
  }

  function followLink(event: MouseEvent<HTMLAnchorElement>, page: Page) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    if (menuOpen) closeMenu('main')
    else if (props.page === page) mainRef.current?.focus()
    props.navigate(page)
  }

  function handleMenuKey(event: KeyboardEvent<HTMLElement>) {
    if (!menuOpen) return
    if (event.key === 'Escape') {
      event.preventDefault()
      closeMenu('menu')
    }
    if (event.key === 'Tab') {
      const controls = event.currentTarget.querySelectorAll<HTMLElement>('a[href], button:not([disabled])')
      const first = controls[0]
      const last = controls[controls.length - 1]
      if (event.shiftKey && event.target === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && event.target === last) {
        event.preventDefault()
        first.focus()
      }
    }
  }

  return <div className="app-shell">
    <a className="skip-link" href="#main-content" inert={menuOpen} onClick={(event) => {
      event.preventDefault()
      mainRef.current?.focus()
    }}>Skip to content</a>
    {menuOpen && <div className="sidebar-backdrop" aria-hidden="true" onClick={() => closeMenu('menu')} />}
    <aside ref={sidebarRef} id="application-navigation" className={menuOpen ? 'sidebar sidebar-open' : 'sidebar'}
      role={menuOpen ? 'dialog' : undefined} aria-modal={menuOpen || undefined}
      aria-label={menuOpen ? 'Workspace navigation' : undefined} onKeyDown={handleMenuKey}>
      <div className="sidebar-header">
        <a className="brand" href="#overview" onClick={(event) => followLink(event, 'overview')}>
          <span className="brand-icon"><Leaf size={22} strokeWidth={2.5} aria-hidden="true" /></span>
          <span className="brand-copy"><strong>WasteWise</strong><small>City waste operations</small></span>
        </a>
        {menuOpen && <button className="icon-button sidebar-close" aria-label="Close navigation" onClick={() => closeMenu('menu')}>
          <X size={19} aria-hidden="true" />
        </button>}
      </div>
      <div className="city-identity">
        <span className="city-icon"><Map size={18} aria-hidden="true" /></span>
        <span><strong>{props.cityName}</strong><small>{props.metadata?.regionName ?? 'Fictional city'}</small></span>
        <span className="city-indicator" aria-hidden="true" />
      </div>
      <nav aria-label="Main navigation" className="sidebar-nav">
        <span className="nav-label">Workspace</span>
        {NAVIGATION.map(({ page, title, icon: Icon }) => (
          <a key={page} href={'#' + page} aria-current={props.page === page ? 'page' : undefined}
            onClick={(event) => followLink(event, page)}><Icon size={17} aria-hidden="true" />{title}</a>
        ))}
      </nav>
      <div className="sidebar-bottom">
        <button className="demo-launch" onClick={() => {
          if (menuOpen) closeMenu('main')
          else mainRef.current?.focus()
          props.startDemo()
        }}>
          <span className="demo-launch-icon"><Play size={17} aria-hidden="true" /></span>
          <span><strong>Demo mode</strong><small>Guided city walkthrough</small></span>
          <ArrowRight size={14} aria-hidden="true" />
        </button>
        <div className="simulated-footer"><Database size={14} aria-hidden="true" /><span>Simulated data</span><CircleHelp size={13} aria-hidden="true" /></div>
      </div>
    </aside>
    <div className="main-shell" inert={menuOpen}>
      <header className="topbar">
        <div className="header-location">
          <button ref={menuButtonRef} className="icon-button mobile-menu" aria-label="Open navigation"
            aria-controls="application-navigation" aria-expanded={menuOpen} aria-haspopup="dialog" onClick={() => setMenuOpen(true)}>
            <Menu size={20} aria-hidden="true" />
          </button>
          <span className="breadcrumbs">Workspace <span aria-hidden="true">/</span> <strong>{active?.title}</strong></span>
          <span className="mobile-brand">WasteWise</span>
        </div>
        <div className="simulation-toolbar" role="group" aria-label="Simulation controls">
          <span className={'simulation-status ' + (props.playing ? 'simulation-running' : '')}>
            <Activity size={14} aria-hidden="true" />
            <span>{props.hasEnded ? 'Complete' : props.playing ? 'Running' : 'Paused'}</span>
          </span>
          <span className="virtual-clock" role="timer" title={local && `${local.date} · America/Toronto`}
            aria-label={local ? `${local.date}, ${time} Toronto time` : 'Day ' + day + ', ' + time}>
            <Clock3 size={15} aria-hidden="true" /><span>Day {day}</span><strong>{time}</strong>
          </span>
          <div className="simulation-buttons">
            <button className="icon-button play-button" aria-label={props.playing ? 'Pause simulation' : 'Play simulation'}
              title={props.hasEnded ? 'Reset simulation to play again' : props.playing ? 'Pause simulation' : 'Play simulation'}
              disabled={props.hasEnded || !!props.datasetLoading} onClick={props.togglePlaying}>
              {props.playing ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
            </button>
            <button className="icon-button" aria-label="Step simulation one hour" title="Step one simulated hour"
              disabled={props.hasEnded || !!props.datasetLoading} onClick={props.step}><SkipForward size={16} aria-hidden="true" /></button>
            <select className="speed-select" aria-label="Simulation speed" value={props.speed}
              onChange={(event) => props.changeSpeed(Number(event.currentTarget.value))}>
              {[1, 2, 4, 8].map((speed) => <option key={speed} value={speed}>{speed}×</option>)}
            </select>
            <button className="icon-button" aria-label="Reset simulation" title="Reset simulation" onClick={props.reset}>
              <RotateCcw size={15} aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>
      <div className="context-bar">
        <div><span className="context-dot" />{props.metadata ? 'Real-world geography · Simulated waste operations' : 'Fictional city simulation'}</div>
        <div className="context-selectors">
        {props.switchDataset && <label><span>Environment</span><select aria-label="City environment"
          value={props.datasetLoading ?? props.dataset ?? 'harbor'}
          onChange={(event) => props.switchDataset?.(event.target.value === 'toronto' ? 'toronto' : 'harbor')}>
          <option value="toronto">Toronto Pilot — Real geography</option>
          <option value="harbor">Harbor City — Procedural simulation</option>
        </select></label>}
        <label><span>Collection policy</span><select aria-label="Live collection policy" value={props.livePolicy}
          disabled={!!props.datasetLoading}
          onChange={(event) => props.policyChanged(event.currentTarget.value === 'traditional' ? 'traditional' : 'adaptive')}>
          <option value="adaptive">Adaptive</option>
          <option value="traditional">Fixed schedule</option>
        </select></label>
        <label><span>Live scenario</span><select value={props.scenario} aria-label="Live scenario"
          disabled={!!props.datasetLoading}
          onChange={(event) => props.scenarioChanged(event.currentTarget.value === 'festival' ? 'festival' : 'standard')}>
          <option value="standard">Standard operations</option>
          <option value="festival">{props.metadata ? 'Riverside demand event' : 'Harbor Festival'}</option>
        </select></label>
        </div>
      </div>
      <main ref={mainRef} id="main-content" className="main-content" aria-label={active?.title} tabIndex={-1}>
        {props.children}
      </main>
    </div>
  </div>
}
