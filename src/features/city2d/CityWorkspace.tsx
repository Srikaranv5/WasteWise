import { Box, ChevronRight, CircleDot, Crosshair, Layers3, Map as MapIcon, MapPin, Pause, Play, RotateCcw, Search, Truck, X } from 'lucide-react'
import { Component, lazy, Suspense, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { CATEGORY_LABELS, TRUCK_IDS } from '../../domain/config'
import { fillColor, fillFraction } from '../../domain/geometry'
import type { BinSpec, RouteTimeline, SimulationEvent, SimulationRun } from '../../domain/model'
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

function BinDetails({ bin, data }: { bin: BinSpec; data: CityWorkspaceProps }) {
  const state = data.run.snapshot.bins[bin.id]
  const forecast = data.forecasts[bin.id]
  const district = data.city.districts.find((item) => item.id === bin.districtId)
  const fraction = fillFraction(state?.fillL ?? 0, bin.capacityL)
  const details = bin.metadata
  const site = data.city.metadata?.sources.find((source) => source.id === details?.sourceId)
  const profile = data.city.metadata?.collection
  const collection = data.run.events.filter(
    (event): event is Extract<SimulationEvent, { type: 'collection' }> =>
      event.type === 'collection' && event.binId === bin.id,
  ).slice(-3).reverse()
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
      {details && <div className="ww-bin-provenance">
        <h3>{details.provenance === 'estimated' ? 'Estimated receptacle location' : 'Documented receptacle location'}</h3>
        <p>{details.street ?? 'Street litter receptacle'} · Asset type {details.receptacleType}</p>
        {site && <p><a href={site.sourceUrl} target="_blank" rel="noreferrer">{site.title}</a> · {details.sourceRecordId}</p>}
        <p>Recorded point {details.originalPosition[1].toFixed(5)}° N, {Math.abs(details.originalPosition[0]).toFixed(5)}° W</p>
        <p>{liters.format(details.snapDistanceMetres)} m to modeled road access</p>
        <p>{details.collectionFrequency
          ? `Published frequency: ${details.collectionFrequency.daysPerWeek} service days/week`
          : `Modeled frequency: ${profile?.serviceProfile === 'public-litter' ? profile.fallbackDaysPerWeek : '—'} service days/week`}</p>
      </div>}
      <div className="ww-city-fill-label"><span>{details ? 'Simulated fill' : 'Current fill'}</span><strong>{Math.round(fraction * 100)}%</strong></div>
      <div className="ww-city-fill-bar" role="progressbar" aria-label="Current fill" aria-valuenow={Math.round(fraction * 100)}>
        <span style={{ width: `${Math.min(1, fraction) * 100}%`, background: fillColor(fraction) }} />
      </div>
      <p className="ww-city-fill-caption">{liters.format(state?.fillL ?? 0)} L of {liters.format(bin.capacityL)} L{details ? ' modeled capacity' : ''}</p>
      <dl className="ww-city-bin-metrics">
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

export default function CityWorkspace(data: CityWorkspaceProps) {
  const {
    city, run, filters, updateFilters, mode, setMode, selectedBinId, selectBin, selectedTruckId, selectTruck,
    replay, livePlaying, liveSpeed, plan,
  } = data
  const [resetCount, setResetCount] = useState(0)
  const [layers, setLayers] = useState(DEFAULT_MAP_LAYERS)
  const [topDown, setTopDown] = useState(false)
  const [lowQuality, setLowQuality] = useState(false)
  const geographic = city.metadata
  const reducedMotion = useReducedCityMotion()
  const nodes = useMemo(() => new Map(city.nodes.map((node) => [node.id, node])), [city.nodes])
  const markers = useMemo(() => getBinMarkers(city, run, filters, data.forecasts), [city, run, filters, data.forecasts])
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
  const routes = useMemo<readonly RouteOverlay[]>(() => {
    const recorded = timeline ? [timeline.route] : geographic ? completed.map(({ route }) => route) : []
    const planned = !timeline && layers.planned ? (plan?.routes ?? []).filter((route) => !recorded.includes(route)) : []
    return [...(layers.completed ? recorded : []).map((route) => ({ route, kind: 'completed' as const })),
      ...planned.map((route) => ({ route, kind: 'planned' as const }))].map(({ route, kind }) => ({
        truckId: route.truckId, kind, points: routePoints(city, route.pathNodeIds, nodes), color: truckColor(route.truckId),
        emphasized: (!selectedTruckId || selectedTruckId === route.truckId) && (kind === 'planned' || !!timeline),
      })).sort((first, second) => Number(first.emphasized) - Number(second.emphasized))
  }, [timeline, plan, nodes, selectedTruckId, city, layers, geographic, completed])
  const trucks = useMemo<readonly TruckMarker[]>(() => {
    const depot = nodes.get(city.depotNodeId)?.position ?? city.bounds.min
    if (timeline) return [{
      id: timeline.route.truckId, color: truckColor(timeline.route.truckId), selected: true, timeline, parked: depot,
    }]
    return TRUCK_IDS.map((id, index) => ({
      id, color: truckColor(id), selected: id === selectedTruckId,
      timeline: liveTimeline(run, id, visualLatencyMinutes),
      // Stationary fleet shares the depot. Offset its parking markers to make each truck selectable.
      parked: geographic ? { x: depot.x + (index - 1) * 0.008, y: depot.y }
        : { x: depot.x + 0.067 + index * 0.06, y: depot.y - 0.07 },
    }))
  }, [city, nodes, run, selectedTruckId, timeline, visualLatencyMinutes, geographic])
  const scene: MapSceneProps = {
    city, nodes, markers: visibleMarkers, selectedBinId, onSelectBin: selectBin, onSelectTruck: selectTruck,
    routes, trucks, resetCount, animated: playing && !reducedMotion, reducedMotion, readClock, layers, topDown, lowQuality,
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
          <div className="ww-city-caption"><Layers3 size={15} /> {geographic ? geographic.regionName : 'Simulated city'}</div>
          <h1>Digital Twin</h1>
          <p>{geographic ? 'Inspect documented receptacles, public service areas, and simulated collection routes.'
            : 'Inspect bins, districts and collection routes in the simulated city.'}</p>
        </div>
        <div className="ww-city-mode" aria-label="City view">
          <button type="button" aria-pressed={mode === '2d'} onClick={() => setMode('2d')}><MapIcon size={16} /> 2D Map</button>
          <button type="button" aria-pressed={mode === '3d'} onClick={() => setMode('3d')}><Box size={16} /> 3D City</button>
        </div>
      </header>

      <div className="ww-city-layout">
        <section className="ww-city-map-card" aria-label="City visualization">
          <div className="ww-city-map-toolbar">
            <span><MapPin size={16} /> {city.name}</span>
            <div>
              <label className="ww-city-route-control">
                <Truck size={15} aria-hidden="true" />
                <select aria-label="Highlight truck route" value={selectedTruckId ?? ''} onChange={(event) => selectTruck(event.currentTarget.value || null)}>
                  <option value="">All routes</option>
                  {TRUCK_IDS.map((id) => <option key={id} value={id}>{id}</option>)}
                </select>
              </label>
              <button type="button" className="ww-city-text-button" aria-label="Reset map camera" onClick={() => setResetCount((count) => count + 1)}>
                <Crosshair size={16} /><span>Reset view</span>
              </button>
            </div>
          </div>
          {geographic && <details className="ww-map-layers">
            <summary>Map layers and display</summary>
            <div>
              {Object.entries(GEOGRAPHIC_LAYERS).map(([key, label]) => <label key={key}>
                <input type="checkbox" checked={layers[key as keyof MapLayers]} onChange={() => toggleLayer(key as keyof MapLayers)} />{label}
              </label>)}
              {mode === '3d' && <>
                <label><input type="checkbox" checked={topDown} onChange={(event) => {
                  setTopDown(event.target.checked); setResetCount((count) => count + 1)
                }} />Top-down camera</label>
                <label><input type="checkbox" checked={lowQuality} onChange={(event) => setLowQuality(event.target.checked)} />Low graphics quality</label>
              </>}
            </div>
          </details>}
          <div className="ww-city-map-stage" aria-label={mode === '3d' ? '3D city view' : '2D city map'} role="region">
            {mode === '2d' ? <Map2D {...scene} /> : <ThreeView scene={scene} />}
            {geographic && <div className="ww-map-attribution">
              <a href={geographic.sources[0]?.licenceUrl} target="_blank" rel="noreferrer">{geographic.sources[0]?.attribution}</a>
            </div>}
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

        <aside className="ww-city-drawer" aria-label="Bin explorer">
          <div className="ww-city-panel-heading"><h2>Bin explorer</h2><span>{markers.length} / {city.bins.length}</span></div>
          <div className="ww-city-filters">
            <div className="ww-city-search"><Search size={16} /><input type="search" aria-label="Search bins" placeholder={geographic ? 'Search ID or street…' : 'Search bins…'} value={filters.search}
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
            {geographic && <GeographicFilters city={city} filters={filters} updateFilters={updateFilters} />}
          </div>
          {selectedBin && <BinDetails bin={selectedBin} data={data} />}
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
