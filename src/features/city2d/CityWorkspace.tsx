import { visualFill } from './visualFill'
import { PRESETS,type CameraMode,type GraphicsReport,type Preset } from '../city3d/graphics'
import { recordedBins } from './recordedBins'
import { forecastBins } from '../../engine/forecast/forecast'
import { torontoClock } from '../../engine/simulation/calendar'
import { Box, ChevronRight, CircleDot, Crosshair, Layers3, Map as MapIcon, MapPin, Pause, Play, RotateCcw, Search, Truck, X } from 'lucide-react'
import { Component, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { CATEGORY_LABELS, TRUCK_IDS } from '../../domain/config'
import { fillColor, fillFraction } from '../../domain/geometry'
import type { BinSpec, DemandTape, RouteTimeline, SimulationEvent, SimulationRun } from '../../domain/model'
import { EMPTY_CITY_FILTERS, type CityFilters, type CityWorkspaceProps } from '../../domain/views'
import Map2D from './Map2D'
import {
  DEFAULT_MAP_LAYERS, GEOGRAPHIC_LAYERS, formatCityTime, getBinMarkers, liveTimeline, markerDisplayColor, routePoints, truckColor,
  type MapLayers, type MapSceneProps, type RouteOverlay, type TruckMarker,
} from './mapPresentation'
import { useMapClock, useReducedCityMotion } from './useMapClock'
import './city.css'

const CityScene = lazy(() => import('../city3d/CityScene'))
const ALL_FILL_LEVELS = [
  { name: 'Below 50%', color: fillColor(0) },
  { name: '50–74%', color: fillColor(0.5) },
  { name: '75–89%', color: fillColor(0.75) },
  { name: '90% and up', color: fillColor(0.9) },
]

const liters = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 })

class SceneBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() { return this.state.failed ? this.props.fallback : this.props.children }
}

let webGLSupport: boolean | undefined

function canRenderWebGL() {
  if (webGLSupport !== undefined) return webGLSupport
  try {
    const context = document.createElement('canvas').getContext('webgl2')
    webGLSupport = context !== null
    context?.getExtension('WEBGL_lose_context')?.loseContext()
  } catch {
    webGLSupport = false
  }
  return webGLSupport
}

function ThreeView({ scene }: { scene: MapSceneProps }) {
  const [phase, setPhase] = useState<'checking' | 'ready' | 'failed'>('checking')
  const contextLost = useCallback(() => { setPhase('failed') }, [])
  useEffect(() => {
    setPhase(canRenderWebGL() ? 'ready' : 'failed')
  }, [])
  const loading = <div className="ww-city-placeholder" role="status">Loading 3D city…</div>
  const fallback = (
    <>
      <div className="ww-city-fallback" role="status">3D is unavailable on this device. Showing the same city in 2D.</div>
      <Map2D {...scene} />
    </>
  )
  if (phase === 'checking') return loading
  if (phase === 'failed') return fallback
  return (
    <SceneBoundary fallback={fallback}>
      <Suspense fallback={loading}>
        <CityScene {...scene} onContextLost={contextLost} />
      </Suspense>
    </SceneBoundary>
  )
}

function BinDetails({ bin, data, focus, openRoutes, history }: { bin: BinSpec; data: CityWorkspaceProps; focus?:()=>void;openRoutes?:()=>void; history?:readonly number[] }) {
  const state = data.run.snapshot.bins[bin.id]
  const forecast = data.forecasts[bin.id]
  const district = data.city.districts.find((item) => item.id === bin.districtId)
  const fraction = fillFraction(state?.fillL ?? 0, bin.capacityL)
  const details = bin.metadata
  const site = data.city.metadata.sources.find((source) => source.id === details?.sourceId)
  const profile = data.city.metadata.collection
  const collection = data.run.events.filter(
    (event): event is Extract<SimulationEvent, { type: 'collection' }> =>
      event.type === 'collection' && event.binId === bin.id && event.minute<=data.run.snapshot.minute,
  ).slice(-3).reverse()
  const recordedRoute=data.replay?data.run.timelines.find(t=>t.id===data.replay?.timelineId):null
  const assignment=recordedRoute?data.run.plans.find(p=>p.id===recordedRoute.planId):data.plan
  const assignedTruck=assignment?.routes.find(route=>route.stops.some(stop=>stop.binId===bin.id))?.truckId
  const overflow=data.run.events.filter(event=>event.type==='overflow'&&event.binId===bin.id&&event.minute<=data.run.snapshot.minute).at(-1)
  return (
    <section className="ww-city-bin-detail" aria-label="Bin details">
      <div className="ww-city-detail-heading">
        <div className="ww-city-detail-icon"><MapPin size={18} /></div>
        <div>
          <h2>{bin.id}</h2>
          <p>{district?.name ?? bin.districtId} · {CATEGORY_LABELS[bin.category]}{details ? ' (modeled stream)' : ''}</p>
        </div>
        <button type="button" className="ww-city-icon-button" aria-label="Close bin details" onClick={() => data.selectBin(null)}>
          <X size={16} />
        </button>
      </div>
      <div className="ww-city-fill-label"><span>{details ? 'Simulated fill' : 'Current fill'}</span><strong>{Math.round(fraction * 100)}%</strong></div>
      <div className="ww-city-fill-bar" role="progressbar" aria-label="Current fill" aria-valuenow={Math.round(fraction * 100)}>
        <span style={{ width: `${Math.min(1, fraction) * 100}%`, background: fillColor(fraction) }} />
      </div>
      <p className="ww-city-fill-caption">{liters.format(state?.fillL ?? 0)} L of {liters.format(bin.capacityL)} L{details ? ' modeled capacity' : ''}</p>
      <dl className="ww-city-bin-metrics">
        <div><dt>Remaining capacity</dt><dd>{liters.format(Math.max(0,bin.capacityL-(state?.fillL??0)))} L</dd></div>
        <div><dt>Assigned truck</dt><dd>{assignedTruck??'Unassigned'}</dd></div>
        {overflow?.type==='overflow'&&<div><dt>Last overflow</dt><dd>{liters.format(overflow.volumeL)} L · {formatCityTime(overflow.minute)}</dd></div>}
        <div><dt>Time to full</dt><dd>{forecast?.etaFullHours == null ? 'Unavailable' : forecast.etaFullHours === 0 ? 'Full now' : `${forecast.etaFullHours.toFixed(1)} h`}</dd></div>
        <div><dt>Priority</dt><dd className={`ww-city-priority-${forecast?.priority ?? 'normal'}`}>{forecast?.priority ?? 'Unavailable'}</dd></div>
        <div><dt>{data.run.config.forecastHorizonHours} h forecast</dt><dd>{forecast ? `${Math.round(forecast.predictedFillFraction * 100)}%` : 'Unavailable'}</dd></div>
        <div><dt>Estimated rate</dt><dd>{forecast ? `${liters.format(forecast.rateLPerHour)} L/h` : 'Unavailable'}</dd></div>
      </dl>
      {forecast && (
        <>
          <p className="ww-city-forecast-note">Forecasts use simulated demand and the next relevant collection opportunity.</p>
          {forecast.reasons.length > 0 && <ul className="ww-city-reasons">{forecast.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>}
        </>
      )}
      {history && history.length > 1 && <details className="bin-fill-history">
        <summary>Recent fill history</summary>
        <ol aria-label="Simulated fill history">{history.map((fill,index) => <li key={index}>
          <span>{index === history.length - 1 ? 'Latest' : (history.length - 1 - index) + ' h ago'}</span>
          <progress aria-label={'Simulated fill, sample ' + (index + 1)} value={Math.round(fill * 100)} max={100} /><strong>{Math.round(fill * 100)}%</strong>
        </li>)}</ol>
      </details>}
      <div className="bin-actions">{focus&&<button className="ww-city-text-button" onClick={focus}><Crosshair size={14}/> Focus bin</button>}
        {assignedTruck&&openRoutes&&<button className="ww-city-text-button" onClick={openRoutes}>View fleet routes <ChevronRight size={14}/></button>}</div>
      {details && <details className="ww-bin-provenance" open><summary>Location and provenance</summary>
        <h3>{details.provenance === 'estimated' ? 'Estimated receptacle location' : 'Documented receptacle location'}</h3>
        <p>{details.street ?? 'Street litter receptacle'} · Asset type {details.receptacleType}</p>
        {site && <p><a href={site.sourceUrl} target="_blank" rel="noreferrer">{site.title}</a> · {details.sourceRecordId}</p>}
        <p>Illustrative street furniture · Modeled waste stream</p>
        <p>Recorded point {details.originalPosition[1].toFixed(5)}° N, {Math.abs(details.originalPosition[0]).toFixed(5)}° W</p>
        <p>{liters.format(details.snapDistanceMetres)} m to modeled road access</p>
        <p>{details.collectionFrequency
          ? `Published frequency: ${details.collectionFrequency.daysPerWeek} service days/week`
          : `Modeled frequency: ${profile?.serviceProfile === 'public-litter' ? profile.fallbackDaysPerWeek : '—'} service days/week`}</p>
      </details>}
      <h3>Recent collections</h3>
      {collection.length === 0 ? <p>Collection history will appear here after service.</p> : (
        <ul className="ww-city-history">
          {collection.map((event) => (
            <li key={`${event.minute}-${event.truckId}`}><span>{formatCityTime(event.minute)}</span><strong>{liters.format(event.collectedL)} L</strong></li>
          ))}
        </ul>
      )}
    </section>
  )
}

function ReplayControls({ data, timeline }: { data: CityWorkspaceProps; timeline: RouteTimeline | null }) {
  const replay = data.replay
  if (!replay || !timeline) return null
  const complete = replay.minute >= timeline.endMinute
  return (
    <section className="ww-city-replay" aria-label="Route playback">
      <div><strong><Truck size={15} /> {timeline.route.truckId} replay</strong><span>{formatCityTime(replay.minute)}</span></div>
      <button type="button" className="ww-city-icon-button" aria-label={replay.playing ? 'Pause replay' : 'Play replay'} onClick={() =>
        data.updateReplay(complete ? { minute: timeline.startMinute, playing: true } : { playing: !replay.playing })}>
        {replay.playing ? <Pause size={16} /> : <Play size={16} />}
      </button>
      <button type="button" className="ww-city-icon-button" aria-label="Restart replay" onClick={() => data.updateReplay({ minute: timeline.startMinute, playing: false })}>
        <RotateCcw size={16} />
      </button>
      <input type="range" aria-label="Replay position" min={timeline.startMinute} max={timeline.endMinute} step={0.5} value={replay.minute}
        onChange={(event) => data.updateReplay({ minute: event.currentTarget.valueAsNumber, playing: false })} />
      <select aria-label="Replay speed" value={replay.speed} onChange={(event) => data.updateReplay({ speed: Number(event.currentTarget.value) })}>
        {[1, 2, 4, 8].map((speed) => <option key={speed} value={speed}>{speed}×</option>)}
      </select>
      <button type="button" className="ww-city-text-button" onClick={data.clearReplay}>Return to live</button>
    </section>
  )
}

function latestCompletedRoutes(run: SimulationRun): readonly RouteTimeline[] {
  const done = new Set(run.completedRouteIds)
  const latest = new Map<string, RouteTimeline>()
  for (let index = run.timelines.length - 1; index >= 0; index--) {
    const timeline = run.timelines[index]
    if (done.has(timeline.id) && !latest.has(timeline.route.truckId)) latest.set(timeline.route.truckId, timeline)
    if (latest.size === TRUCK_IDS.length) break
  }
  return [...latest.values()].sort((a, b) => a.route.truckId.localeCompare(b.route.truckId))
}

function GeographicFilters({ city, filters, updateFilters }: Pick<CityWorkspaceProps, 'city' | 'filters' | 'updateFilters'>) {
  const types = [...new Set(city.bins.flatMap((bin) => bin.metadata ? [bin.metadata.receptacleType] : []))].sort()
  const frequencies = [...new Set(city.bins.flatMap((bin) =>
    bin.metadata?.collectionFrequency ? [bin.metadata.collectionFrequency.daysPerWeek] : []))].sort((a, b) => a - b)
  const areas = city.areas?.filter((area) => area.kind === 'public-litter') ?? []
  return <details className="ww-geo-filters">
    <summary>Provenance and service filters</summary>
    <div className="ww-geo-filter-grid">
      <label>Priority<select value={filters.priority ?? 'all'} onChange={(event) => updateFilters({ priority: event.target.value as CityFilters['priority'] })}>
        <option value="all">All priorities</option>
        {['normal', 'watch', 'high', 'critical'].map((name) => <option key={name} value={name}>{name}</option>)}
      </select></label>
      <label>Location provenance<select value={filters.provenance ?? 'all'} onChange={(event) => updateFilters({ provenance: event.target.value as CityFilters['provenance'] })}>
        <option value="all">All locations</option><option value="municipal-record">Municipal record</option>
        <option value="estimated">Estimated</option>
      </select></label>
      <label>Receptacle type<select value={filters.receptacle ?? 'all'} onChange={(event) => updateFilters({ receptacle: event.target.value })}>
        <option value="all">All types</option>{types.map((type) => <option key={type}>{type}</option>)}
      </select></label>
      <label>Collection frequency<select value={filters.frequency ?? 'all'} onChange={(event) => updateFilters({ frequency: event.target.value })}>
        <option value="all">All frequencies</option><option value="modeled">Modeled frequency</option>
        {frequencies.map((days) => <option value={days} key={days}>{days} days/week</option>)}
      </select></label>
      <label>Service profile<select value={filters.serviceProfile ?? 'all'} onChange={(event) => updateFilters({ serviceProfile: event.target.value as CityFilters['serviceProfile'] })}>
        <option value="all">All profiles</option><option value="public-litter">Public litter</option>
      </select></label>
      <label>Litter service area<select value={filters.serviceArea ?? 'all'} onChange={(event) => updateFilters({ serviceArea: event.target.value })}>
        <option value="all">All service areas</option>{areas.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select></label>
    </div>
  </details>
}

interface LivingCityProps extends CityWorkspaceProps {
  readonly openingPreview: boolean
  readonly onOpenRoutes: () => void
  readonly tape: DemandTape
  readonly toggleLive: () => void
  readonly changeSpeed: (speed: number) => void
  readonly startCityTour: () => void
  readonly tourStep: number | null
}

export default function CityWorkspace(data: LivingCityProps) {
  const {
    city, run, filters, updateFilters, mode, setMode, selectedBinId, selectBin, selectedTruckId, selectTruck,
    replay, livePlaying, liveSpeed, plan,
  } = data
  const [resetCount, setResetCount] = useState(0)
  const [layers, setLayers] = useState(DEFAULT_MAP_LAYERS)
  const [topDown, setTopDown] = useState(false)
  const [preset,setPreset]=useState<Preset>('Balanced')
  const [quality,setQuality]=useState<Preset>('Balanced')
  const [density,setDensity]=useState<number>(PRESETS.Balanced.count)
  const [trafficPlaying,setTrafficPlaying]=useState(true)
  const [explorerOpen, setExplorerOpen] = useState(false)
  const [status,setStatus]=useState(true)
  const [cameraMode,setCameraMode]=useState<CameraMode>('overview')
  const [report,setReport]=useState<GraphicsReport>({fps:0,renderer:''})
  const [fullscreen,setFullscreen]=useState(false)
  const card=useRef<HTMLElement>(null)
  const badSamples=useRef(0)
  const rendererChecked=useRef(false)
  const effectiveCount=Math.min(density,PRESETS[quality].max)
  function choosePreset(value:Preset){
    setPreset(value);setQuality(value);setDensity(PRESETS[value].count);badSamples.current=0
  }
  const onReport=useCallback((sample:GraphicsReport)=>{
    setReport(sample)
    if(!rendererChecked.current){
      rendererChecked.current=true
      if(/swiftshader|llvmpipe|software rasterizer/i.test(sample.renderer))setQuality('Performance')
    }
    badSamples.current=sample.fps>0&&sample.fps<32?badSamples.current+1:0
    if(badSamples.current>=2){
      badSamples.current=0
      setQuality(q=>q==='Ultra'?'Balanced':'Performance')
      if(quality==='Performance')setDensity(n => n <= 12 ? n : Math.max(12, Math.floor(n * .75)))
    }
  },[quality])
  useEffect(()=>{
    const sync=()=>setFullscreen(document.fullscreenElement===card.current)
    document.addEventListener('fullscreenchange',sync)
    return ()=>document.removeEventListener('fullscreenchange',sync)
  },[])
  async function toggleFullscreen(){
    if(document.fullscreenElement)await document.exitFullscreen()
    else if(card.current?.requestFullscreen){try{await card.current.requestFullscreen()}catch{setFullscreen(v=>!v)}}
    else setFullscreen(v=>!v)
  }
  useEffect(()=>{
    if(!fullscreen)return
    const escape=(e:KeyboardEvent)=>{if(e.key==='Escape')setFullscreen(false)}
    window.addEventListener('keydown',escape);return ()=>window.removeEventListener('keydown',escape)
  },[fullscreen])
  useEffect(()=>{
    if(data.tourStep===0){setCameraMode('overview');setTrafficPlaying(true);setResetCount(c=>c+1)}
    if(data.tourStep===1)setCameraMode('bin')
    if(data.tourStep===3)setCameraMode('follow')
  },[data.tourStep,run.config])
  const { metadata } = city
  const reducedMotion = useReducedCityMotion()
  const nodes = useMemo(() => new Map(city.nodes.map((node) => [node.id, node])), [city.nodes])
  const replaying=!!replay
  const history=useMemo(()=>replaying?recordedBins(run,data.tape):null,[run,data.tape,replaying])
  const displayRun=useMemo(()=>history&&replay?{...run,snapshot:{...run.snapshot,minute:replay.minute,bins:history(replay.minute)}}:run,[run,replay,history])
  const forecasts=useMemo(()=>history?forecastBins(displayRun.snapshot,city,run.config):data.forecasts,[history,displayRun,city,run.config,data.forecasts])
  const markers = useMemo(() => getBinMarkers(city, displayRun, filters, forecasts), [city, displayRun, filters, forecasts])
  const visibleMarkers = useMemo(() => layers.bins ? markers.map((marker) => ({
    ...marker, color: markerDisplayColor(marker, layers),
  })) : [], [layers, markers])
  const selectedBin = city.bins.find((bin) => bin.id === selectedBinId)
  const timeline = replay ? run.timelines.find((item) => item.id === replay.timelineId) ?? null : null
  const completed = useMemo(() => latestCompletedRoutes(run), [run])
  const replayActive = replay != null && timeline != null
  const playing = replayActive ? replay.playing : livePlaying
  const minute = replayActive ? replay.minute : run.snapshot.minute
  const visualLatencyMinutes = !replayActive && livePlaying && !reducedMotion ? 30 * liveSpeed : 0
  const readClock = useMapClock(
    timeline?.id ?? city.id, minute, playing && !reducedMotion, replayActive ? 2.5 * replay.speed : 30 * liveSpeed,
  )
  const fillAt=useMemo(()=>visualFill(displayRun,data.tape,minute,playing?(replayActive?2.5*(replay?.speed??1):30*liveSpeed):0),
    [displayRun,data.tape,minute,playing,replayActive,replay?.speed,liveSpeed])
  const routes = useMemo<readonly RouteOverlay[]>(() => {
    const recorded = timeline ? [timeline.route] : completed.map(({ route }) => route)
    const planned = !timeline && layers.planned ? (plan?.routes ?? []).filter((route) => !recorded.includes(route)) : []
    return [...(layers.completed ? recorded : []).map((route) => ({ route, kind: 'completed' as const })),
      ...planned.map((route) => ({ route, kind: 'planned' as const }))].map(({ route, kind }) => ({
        truckId: route.truckId, kind, points: routePoints(city, route.pathNodeIds, nodes), color: truckColor(route.truckId),
        emphasized: (!selectedTruckId || selectedTruckId === route.truckId) && (kind === 'planned' || !!timeline),
      })).sort((first, second) => Number(first.emphasized) - Number(second.emphasized))
  }, [timeline, plan, nodes, selectedTruckId, city, layers, completed])
  const trucks = useMemo<readonly TruckMarker[]>(() => {
    const depot = nodes.get(city.depotNodeId)?.position ?? city.bounds.min
    if (timeline) return [{
      id: timeline.route.truckId, color: truckColor(timeline.route.truckId), selected: true, timeline, parked: depot,
    }]
    return TRUCK_IDS.map((id, index) => ({
      id, color: truckColor(id), selected: id === selectedTruckId,
      timeline: liveTimeline(run, id, visualLatencyMinutes),
      // Stationary fleet shares the depot. Offset its parking markers to make each truck selectable.
      parked: { x: depot.x + (index - 1) * 0.008, y: depot.y },
    }))
  }, [city, nodes, run, selectedTruckId, timeline, visualLatencyMinutes])
  const fillHistory = useMemo(() => {
    if (!selectedBin) return undefined
    const hours = Math.min(5, Math.floor(minute / 60))
    const read = visualFill(displayRun, data.tape, minute, (hours + 1) * 60)
    return Array.from({ length: hours + 1 }, (_, index) =>
      Math.min(1, read(selectedBin.id, minute - (hours - index) * 60) / selectedBin.capacityL))
  }, [selectedBin, minute, displayRun, data.tape])
  const localTime=torontoClock(city.metadata.collection.startDate,minute)
  const servicing=trucks.flatMap(t=>t.timeline?.route.stops.filter(s=>minute>=s.arrivalMinute&&minute<s.arrivalMinute+s.serviceMinutes).map(s=>t.id+' · '+s.binId)??[])
  const activeTrucks=trucks.filter(t=>t.timeline&&minute>=t.timeline.startMinute&&minute<t.timeline.endMinute).length
  function chooseCamera(value:CameraMode){
    if((value==='bin'||value==='street')&&!selectedBinId)selectBin(markers[0]?.spec.id??city.bins[0].id)
    if(value==='follow'&&!selectedTruckId)selectTruck(trucks.find(t=>t.timeline)?.id??trucks[0].id)
    setTopDown(false);setCameraMode(value);setResetCount(v=>v+1)
  }
  const stagePreview = data.openingPreview && !reducedMotion && !playing && !replayActive
  const showExplorer = explorerOpen || Boolean(selectedBin)
  const scene: MapSceneProps = {
    city, nodes, markers: visibleMarkers, selectedBinId, onSelectBin: selectBin, onSelectTruck: selectTruck,
    routes, trucks, resetCount, animated: playing && !reducedMotion, reducedMotion, readClock, layers, topDown,
    living:{stagePreview,fillAt,quality,count:effectiveCount,trafficPlaying,resetKey:run.config,cameraMode,onExplore:()=>setCameraMode('free'),report:onReport,status},
  }
  function toggleLayer(layer: keyof MapLayers) {
    setLayers((previous) => ({ ...previous, [layer]: !previous[layer],
      ...(layer === 'frequency' && !previous.frequency && { forecast: false }),
      ...(layer === 'forecast' && !previous.forecast && { frequency: false }),
    }))
  }

  return (
    <div className="ww-city">
      <header className="ww-city-heading">
        <div>
          <div className="ww-city-caption"><Layers3 size={15} /> Toronto pilot</div>
          <h1 aria-label="Digital Twin">{metadata.regionName}</h1>
          <p>Real Toronto geography · Simulated traffic and waste operations</p>
        </div>
        <div className="ww-city-heading-actions">
          <button className="app-button" type="button" aria-expanded={showExplorer} aria-controls="bin-explorer"
            onClick={() => { if (showExplorer) selectBin(null); setExplorerOpen(!showExplorer) }}>
            <Search size={15}/> {showExplorer?'Hide bin explorer':'Bin explorer'}</button>
        <div className="ww-city-mode" aria-label="City view">
          <button type="button" aria-pressed={mode === '2d'} onClick={() => setMode('2d')}><MapIcon size={16} /> 2D Map</button>
          <button type="button" aria-pressed={mode === '3d'} onClick={() => setMode('3d')}><Box size={16} /> 3D City</button>
        </div></div>
      </header>

      <div className="ww-city-layout" data-inspector={showExplorer}>
        <section ref={card} className={'ww-city-map-card'+(fullscreen?' ww-city-fullscreen':'')} aria-label="City visualization">
          <div className="ww-city-map-toolbar">

            <div>
              <label className="ww-city-route-control">
                <Truck size={15} aria-hidden="true" />
                <select aria-label="Highlight truck route" value={selectedTruckId ?? ''} onChange={(event) => selectTruck(event.currentTarget.value || null)}>
                  <option value="">All routes</option>
                  {TRUCK_IDS.map((id) => <option key={id} value={id}>{id}</option>)}
                </select>
              </label>
              <button type="button" className="ww-city-text-button" aria-label="Reset map camera" onClick={() => chooseCamera('overview')}>
                <Crosshair size={16} /><span>Reset view</span>
              </button>
            </div>
          {mode==='3d'&&<div className="ww-city-controls">
            <label>Camera <select aria-label="City camera" value={cameraMode} onChange={event=>chooseCamera(event.target.value as CameraMode)}>
              <option value="overview">Overview</option><option value="free">Free exploration</option><option value="street">Street level</option>
              <option value="bin">Inspect bin</option><option value="follow">Follow truck</option></select></label>
            <label>Graphics <select aria-label="Graphics preset" value={preset} onChange={event=>choosePreset(event.target.value as Preset)}>
              {Object.keys(PRESETS).map(p=><option key={p}>{p}</option>)}</select></label>
            <button onClick={data.startCityTour}>Living Toronto tour</button><button aria-pressed={fullscreen} onClick={()=>void toggleFullscreen()}>{fullscreen?'Exit fullscreen':'Fullscreen'}</button>
          </div>}
          <details className="ww-map-layers">
            <summary>Map layers and display</summary>
            <div>
              {Object.entries(GEOGRAPHIC_LAYERS).map(([key, label]) => <label key={key}>
                <input type="checkbox" checked={layers[key as keyof MapLayers]} onChange={() => toggleLayer(key as keyof MapLayers)} />{label}
              </label>)}
              {mode === '3d' && <>
                <label><input type="checkbox" checked={topDown} onChange={(event) => {
                  setCameraMode('overview');setTopDown(event.target.checked); setResetCount((count) => count + 1)
                }} />Top-down camera</label>
                <label><input type="checkbox" checked={status} onChange={event=>setStatus(event.target.checked)}/>Bin status markers</label>
                <label><input type="checkbox" checked={trafficPlaying} onChange={event=>setTrafficPlaying(event.target.checked)}/>Animate civilian traffic</label>
                <label>Traffic density <input aria-label="Traffic density" type="range" min="0" max={PRESETS[preset].max} value={density}
                  onChange={event=>setDensity(event.currentTarget.valueAsNumber)}/>{effectiveCount}</label>
                <small>{report.renderer} {report.fps>0&&(' · '+report.fps+' FPS')} · {quality}{quality!==preset?' (automatically reduced)':''}</small>
              </>}
            </div>
          </details></div>
          <div className="ww-city-map-stage" aria-label={mode === '3d' ? '3D city view' : '2D city map'} role="region">
            {mode === '2d' ? <Map2D {...scene} /> : <ThreeView scene={scene} />}
            {mode==='3d'&&<div className="ww-living-hud" data-quality={quality} data-cars={effectiveCount} data-calls={report.calls} data-triangles={report.triangles} data-geometries={report.geometries} data-textures={report.textures} aria-label="City activity">
              <strong>{localTime.time} · {replayActive?'Route replay':stagePreview?'Traffic preview':'Waste simulation'} · {playing?'Running':'Paused'}</strong>
              <span>{effectiveCount} cars · {activeTrucks} active trucks · {city.bins.length} bins · {city.bins.filter(b=>displayRun.snapshot.bins[b.id].fillL>=b.capacityL*.9).length} critical</span>
              {servicing.length>0&&<span>Servicing {servicing.join(', ')}</span>}
              <div><button aria-label={playing?'Pause city':'Play city'} onClick={() => {
                if (replay && timeline) {
                  data.updateReplay(replay.minute >= timeline.endMinute ? { minute: timeline.startMinute, playing: true } : { playing: !replay.playing })
                } else data.toggleLive()
              }}>{playing?<Pause size={14}/>:<Play size={14}/>}</button>
              <select aria-label="City clock speed" value={replay?.speed??liveSpeed} onChange={e=>replay?data.updateReplay({speed:Number(e.target.value)}):data.changeSpeed(Number(e.target.value))}>
                {[1,2,4,8].map(v=><option key={v} value={v}>{v}×</option>)}</select></div>
            </div>}
            {fullscreen&&selectedBin&&<div className="ww-fullscreen-details"><BinDetails bin={selectedBin} history={fillHistory} data={{...data,run:displayRun,forecasts}}/></div>}
            <div className="ww-map-attribution">
              <a href={metadata.sources[0]?.licenceUrl} target="_blank" rel="noreferrer">{metadata.sources[0]?.attribution}</a>
            </div>
          </div>
          <div className="ww-city-legend" aria-label={layers.frequency ? 'Collection frequency legend' : layers.forecast ? 'Forecast risk legend' : 'Bin fill legend'}>
            <span>{layers.frequency ? 'Days serviced/week' : layers.forecast ? 'Simulated forecast risk' : 'Bin fill'}</span>
            {(layers.frequency ? [{name: '7', color: '#6bd7f6'}, {name: '5–6', color: '#aa99f2'},
              {name: '1–4', color: '#efb86a'}, {name: 'Modeled', color: '#9ca9b9'}]
              : layers.forecast ? ALL_FILL_LEVELS.map((step, index) => ({ ...step, name: ['Normal', 'Watch', 'High', 'Critical'][index] }))
                : ALL_FILL_LEVELS).map((step) => <span key={step.name}><i style={{ background: step.color }} />{step.name}</span>)}
            {routes.length > 0 && <span className="ww-city-route-legend">{replayActive ? 'Recorded route' : plan && run.plans.includes(plan) ? 'Dispatch routes' : 'Preview routes'}</span>}
          </div>
          <ReplayControls data={data} timeline={timeline} />
          {!replayActive && completed.length > 0 && (
            <div className="ww-city-recent-replays">
              <span>Latest completed routes</span>
              {completed.map((route) => (
                <button className="ww-city-text-button" key={route.id} type="button"
                  aria-label={`Replay route for ${route.route.truckId}`} onClick={() => data.startReplay(route)}>
                  <Play size={13} />{route.route.truckId}
                </button>
              ))}
            </div>
          )}
        </section>

        <aside id="bin-explorer" className="ww-city-drawer" hidden={!showExplorer} aria-label="Bin explorer">
          <div className="ww-city-panel-heading"><h2>Bin explorer</h2><span>{markers.length} / {city.bins.length}</span></div>
          {selectedBin && <BinDetails bin={selectedBin} history={fillHistory} data={{...data,run:displayRun,forecasts}}
            focus={mode==='3d'?()=>chooseCamera('bin'):undefined}
            openRoutes={()=>{selectTruck((plan?.routes.find(route=>route.stops.some(stop=>stop.binId===selectedBin.id)))?.truckId??null);data.onOpenRoutes()}} />}
          <div className="ww-city-filters">
            <div className="ww-city-search"><Search size={16} /><input type="search" aria-label="Search bins" placeholder="Search ID or street…" value={filters.search}
              onChange={(event) => updateFilters({ search: event.currentTarget.value })} /></div>
            <label>District<select aria-label="District" value={filters.district} onChange={(event) => {
              const selected = city.districts.find((district) => district.id === event.currentTarget.value)
              updateFilters({ district: selected?.id ?? 'all' })
            }}>
              <option value="all">All districts</option>
              {city.districts.map((district) => <option key={district.id} value={district.id}>{district.name}</option>)}
            </select></label>
            <div className="ww-basic-filter-pair">
              <label>Waste category<select aria-label="Waste category" value={filters.category} onChange={(event) => {
                const category = event.currentTarget.value
                if (category === 'all' || category === 'general' || category === 'recycling' || category === 'organic') updateFilters({ category })
              }}>
                <option value="all">All categories</option>
                {Object.entries(CATEGORY_LABELS).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
              </select></label>
              <label>Fill level<select aria-label="Fill level" value={filters.fill} onChange={(event) => {
                const fill = event.currentTarget.value
                if (fill === 'all' || fill === 'low' || fill === 'watch' || fill === 'high' || fill === 'critical') updateFilters({ fill })
              }}>
                <option value="all">All levels</option>
                <option value="low">Below 50%</option>
                <option value="watch">50–74%</option>
                <option value="high">75–89%</option>
                <option value="critical">90% and up</option>
              </select></label>
            </div>
            <GeographicFilters city={city} filters={filters} updateFilters={updateFilters} />
          </div>
          <div className="ww-city-directory">
            {markers.length === 0 ? (
              <div className="ww-city-empty" role="status"><CircleDot size={19} /><p>No bins match these filters.</p>
                <button type="button" className="ww-city-text-button" onClick={() => updateFilters(EMPTY_CITY_FILTERS)}>Clear filters</button>
              </div>
            ) : (
              <ul aria-label="Matching bins">
                {markers.map((marker) => (
                  <li key={marker.spec.id}>
                    <button type="button" aria-label={`Inspect ${marker.spec.id}`} aria-pressed={selectedBinId === marker.spec.id}
                      onClick={() => selectBin(marker.spec.id)}>
                      <i style={{ background: marker.color }} /><strong>{marker.spec.id}</strong>
                      <span>{Math.round(marker.fraction * 100)}%</span><ChevronRight size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </div>
    </div>
  )
}
