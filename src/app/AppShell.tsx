import { type KeyboardEvent, type MouseEvent, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  Activity, ArrowRight, ChartNoAxesCombined, CircleHelp, Clock3, Database, Gauge, Layers3, PanelLeftClose, PanelLeftOpen,
  Map, Menu, Pause, Play, RotateCcw, Route, Settings2, SkipForward, X,
} from 'lucide-react'
import type { Policy } from '../domain/model'
import type { CityDatasetMetadata } from '../domain/datasets'
import type { Page } from '../domain/views'
import { DAY_MINUTES, TORONTO_EVENT } from '../domain/config'
import { torontoClock } from '../engine/simulation/calendar'
import type { LiveScenario } from '../state/persistence'

export const NAVIGATION = [
  { page: 'twin', title: 'Digital Twin', label: 'City', icon: Layers3 },
  { page: 'overview', title: 'Overview', label: 'Overview', icon: Gauge },
  { page: 'routes', title: 'Route Optimizer', label: 'Fleet & Routes', icon: Route },
  { page: 'comparison', title: 'Strategy Comparison', label: 'Insights', icon: ChartNoAxesCombined },
  { page: 'settings', title: 'Settings and Methodology', label: 'Settings', icon: Settings2 },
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
  readonly metadata: CityDatasetMetadata
  readonly minute: number
  readonly playing: boolean
  readonly speed: number
  readonly scenario: LiveScenario
  readonly scenarioChanged: (name: LiveScenario) => void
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
  const [expanded, setExpanded] = useState(false)
  const resetDialog = useRef<HTMLDialogElement>(null)
  const sidebarRef = useRef<HTMLElement>(null)
  const menuButtonRef = useRef<HTMLButtonElement>(null)
  const mainRef = useRef<HTMLElement>(null)
  const closeFocus = useRef<'menu' | 'main' | null>(null)
  const previousPage = useRef(props.page)
  const { day } = virtualTime(props.minute)
  const local = torontoClock(props.metadata.collection.startDate, props.minute)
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
      const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('a[href], button:not([disabled])'))
        .filter((control) => control.getClientRects().length > 0)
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

  return <div className="app-shell" data-page={props.page} data-expanded={expanded}>
    <a className="skip-link" href="#main-content" inert={menuOpen} onClick={(event) => {
      event.preventDefault()
      mainRef.current?.focus()
    }}>Skip to content</a>
    {menuOpen && <div className="sidebar-backdrop" aria-hidden="true" onClick={() => closeMenu('menu')} />}
    <aside ref={sidebarRef} id="application-navigation" className={menuOpen ? 'sidebar sidebar-open' : 'sidebar'}
      role={menuOpen ? 'dialog' : undefined} aria-modal={menuOpen || undefined}
      aria-label={menuOpen ? 'Workspace navigation' : undefined} onKeyDown={handleMenuKey}>
      <div className="sidebar-header">
        <a className="brand" href="#twin" aria-label="WasteWise City" onClick={(event) => followLink(event, 'twin')}>
          <img className="brand-icon" src={import.meta.env.BASE_URL + 'wastewise.svg'} alt="" />
          <span className="brand-copy"><strong>WasteWise</strong><small>City waste operations</small></span>
        </a>
        {menuOpen && <button className="icon-button sidebar-close" aria-label="Close navigation" onClick={() => closeMenu('menu')}>
          <X size={19} aria-hidden="true" />
        </button>}
      </div>
      <div className="city-identity">
        <span className="city-icon"><Map size={18} aria-hidden="true" /></span>
        <span><strong>{props.cityName}</strong><small>{props.metadata.regionName}</small></span>
        <span className="city-indicator" aria-hidden="true" />
      </div>
      <nav aria-label="Main navigation" className="sidebar-nav">

        {NAVIGATION.map(({ page, title, label, icon: Icon }) => (
          <a key={page} href={'#' + page} title={label} aria-label={title} aria-current={props.page === page ? 'page' : undefined}
            onClick={(event) => followLink(event, page)}><Icon size={17} aria-hidden="true" /><span>{label}</span></a>
        ))}
      </nav>
      <div className="sidebar-bottom">
        <button className="icon-button rail-toggle" aria-label={expanded?'Collapse sidebar':'Expand sidebar'} title={expanded?'Collapse sidebar':'Expand sidebar'} aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}>
          {expanded?<PanelLeftClose size={17}/>:<PanelLeftOpen size={17}/>}
        </button>
        <button className="demo-launch" aria-label="Demo mode" title="Demo mode" onClick={() => {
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
          <span className="breadcrumbs"><b>WasteWise</b><span aria-hidden="true">/</span><strong>{active?.label}</strong><span className="bar-environment">Toronto pilot</span></span>
          <span className="mobile-brand">WasteWise</span>
        </div>
        <div className="simulation-toolbar" role="group" aria-label="Simulation controls">
          <span className={'simulation-status ' + (props.playing ? 'simulation-running' : '')}>
            <Activity size={14} aria-hidden="true" />
            <span>{props.hasEnded ? 'Complete' : props.playing ? 'Running' : 'Paused'}</span>
          </span>
          <span className="virtual-clock" role="timer" title={`${local.date} · America/Toronto`}
            aria-label={`${local.date}, ${local.time} Toronto time`}>
            <Clock3 size={15} aria-hidden="true" /><span>Day {day}</span><strong>{local.time}</strong>
          </span>
          <div className="simulation-buttons">
            <button className="icon-button play-button" aria-label={props.playing ? 'Pause simulation' : 'Play simulation'}
              title={props.hasEnded ? 'Reset simulation to play again' : props.playing ? 'Pause simulation' : 'Play simulation'}
              disabled={props.hasEnded} onClick={props.togglePlaying}>
              {props.playing ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
            </button>
            <button className="icon-button" aria-label="Step simulation one hour" title="Step one simulated hour"
              disabled={props.hasEnded} onClick={props.step}><SkipForward size={16} aria-hidden="true" /></button>
            <select className="speed-select" aria-label="Simulation speed" value={props.speed}
              onChange={(event) => props.changeSpeed(Number(event.currentTarget.value))}>
              {[1, 2, 4, 8].map((speed) => <option key={speed} value={speed}>{speed}×</option>)}
            </select>
            <button className="icon-button" aria-label="Reset simulation" title="Reset simulation" onClick={() => props.minute > 0 ? resetDialog.current?.showModal() : props.reset()}>
              <RotateCcw size={15} aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>
      <dialog ref={resetDialog} className="reset-dialog" aria-labelledby="reset-title">
        <h2 id="reset-title">Reset the simulation?</h2>
        <p>This clears the current run and recorded routes. Saved settings stay available.</p>
        <form method="dialog"><button className="icon-button" autoFocus>Cancel</button>
          <button className="app-button" onClick={props.reset}>Reset run</button></form>
      </dialog>
      <div className="context-bar">
        <div><span className="context-dot" />Real-world geography · Simulated waste operations</div>
        <div className="context-selectors">
        <label><span>Collection policy</span><select aria-label="Live collection policy" value={props.livePolicy}
          onChange={(event) => props.policyChanged(event.currentTarget.value === 'traditional' ? 'traditional' : 'adaptive')}>
          <option value="adaptive">Adaptive</option>
          <option value="traditional">Fixed schedule</option>
        </select></label>
        <label><span>Live scenario</span><select value={props.scenario} aria-label="Live scenario"
          onChange={(event) => props.scenarioChanged(event.currentTarget.value === 'event' ? 'event' : 'standard')}>
          <option value="standard">Standard operations</option>
          <option value="event">{TORONTO_EVENT.name}</option>
        </select></label>
        </div>
      </div>
      <main ref={mainRef} id="main-content" className="main-content" aria-label={active?.title} tabIndex={-1}>
        {props.children}
      </main>
    </div>
  </div>
}
