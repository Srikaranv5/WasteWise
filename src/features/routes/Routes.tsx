import { ArrowRight, Clock3, Map, Play, Route as RouteIcon, Truck, Waypoints } from 'lucide-react'
import { fleet, RESPONSE_TRUCK_ID, TRUCK_COLORS, TRUCK_IDS } from '../../domain/config'
import type { RoutesProps } from '../../domain/views'
import CityPreview from '../overview/CityPreview'
import {
  Badge, Empty, PageHeading, PanelHeading, formatInteger, formatNumber, formatPercent, formatPrecise, formatTime,
} from '../overview/analytics-ui'
import './routes.css'

function truckColor(truckId: string) {
  return TRUCK_COLORS[TRUCK_IDS.findIndex((id) => id === truckId)] ?? '#34d399'
}

export default function Routes({
  city, run, plan, policy, forecasts, setPolicy, previewRoutes, selectedTruckId,
  selectTruck, onInspectBin, onOpenMap, startReplay,
}: RoutesProps) {
  const recordedPlan = Boolean(plan && run.plans.includes(plan))
  const specs = fleet(run.config.assumptions)
  const selectedRoute = plan?.routes.find((route) => route.truckId === selectedTruckId) ?? plan?.routes[0]
  const selectedSpec = specs.find((truck) => truck.id === selectedRoute?.truckId)
  const completed = new Set(run.completedRouteIds)
  const history = run.timelines.filter((timeline) => completed.has(timeline.id)).slice().reverse()
  const previewDistance = plan?.routes.reduce((total, route) => total + route.distanceKm, 0) ?? 0
  const previewStops = plan?.routes.reduce((total, route) => total + route.stops.length, 0) ?? 0
  const responseRun = plan?.kind === 'response'
  const idleLabel = (truckId: string) => responseRun ? 'Not on this run'
    : truckId === RESPONSE_TRUCK_ID && plan?.policy === 'adaptive' ? 'Reserve for daytime response runs' : 'No stops assigned'

  return <section className="analytics-page routes-page" aria-label="Route Optimizer">
    <PageHeading title="Route Optimizer" description="Plan depot-to-depot collection shifts and review completed routes."
      action={<Badge tone="accent"><Waypoints size={13} /> Route planning</Badge>} />

    <section className="analytics-panel analytics-panel-content routes-toolbar">
      <div>
        <PanelHeading title="Dispatch preview" description="Use the current bin snapshot to plan a hypothetical dispatch." />
        <p className="routes-policy-note">
          {policy === 'adaptive'
            ? 'Predictive urgency, feasible route insertion, and bounded route improvement. The reserve truck runs a 10:00 response for bins at risk of overflowing.'
            : 'Fixed road sweep of public litter targets due in the modeled service window.'}
        </p>
      </div>
      <div className="routes-toolbar-actions">
        <label className="analytics-label">Collection policy
          <select className="analytics-select" value={policy}
            onChange={(event) => setPolicy(event.target.value === 'traditional' ? 'traditional' : 'adaptive')}>
            <option value="adaptive">WasteWise adaptive</option>
            <option value="traditional">Traditional fixed schedule</option>
          </select>
        </label>
        <button className="analytics-button primary" onClick={previewRoutes}><RouteIcon size={16} /> Preview routes</button>
      </div>
    </section>

    <div className="route-fleet-strip" aria-label="Operational fleet">
      {specs.map(spec => {
        const status = run.snapshot.trucks[spec.id]?.status
        return <article key={spec.id}><Truck size={15} style={{color:truckColor(spec.id)}}/><strong>{spec.id}</strong>
          <span>{status==='service'?'Collecting':status==='travel'?'En route':'Available'}</span></article>
      })}
    </div>
    {plan ? <>
      <section className="analytics-panel analytics-panel-content">
        <PanelHeading title={responseRun ? 'Response run' : recordedPlan ? 'Dispatched fleet' : 'Planned fleet'}
          description={responseRun
            ? `${formatTime(plan.dispatchMinute)} · ${RESPONSE_TRUCK_ID} serves ${previewStops} bins forecast to overflow before the evening shift · ${formatPrecise(previewDistance)} km`
            : `Preview for ${formatTime(plan.dispatchMinute)} · ${previewStops} stops · ${formatPrecise(previewDistance)} km`}
          action={<Badge>{recordedPlan ? 'Recorded dispatch' : 'Preview only'}</Badge>} />
        <div className="routes-fleet">
          {specs.map((spec) => {
            const route = plan.routes.find((item) => item.truckId === spec.id)
            return <button type="button" className="routes-truck" key={spec.id}
              aria-pressed={selectedRoute?.truckId === spec.id}
              disabled={!route}
              onClick={() => selectTruck(spec.id)}
              title={route ? `Inspect planned route for ${spec.id}` : `${spec.id}: ${idleLabel(spec.id)}`}>
              <div>
                <span className="routes-truck-icon" style={{ color: truckColor(spec.id) }}><Truck size={17} aria-hidden="true" /></span>
                <strong>{spec.id}</strong>
                {route && <ArrowRight className="routes-truck-arrow" size={15} aria-hidden="true" />}
              </div>
              {route ? <><span>{route.stops.length} stops · {formatPrecise(route.distanceKm)} km</span>
                <small>{formatInteger(route.durationMinutes)} min · {formatPercent(route.reservedLoadL / spec.capacityL)} capacity reserved</small></>
                : <span>{idleLabel(spec.id)}</span>}
            </button>
          })}
        </div>
      </section>

      {selectedRoute && selectedSpec ? <div className="analytics-split routes-workspace">
        <section className="analytics-panel routes-map">
          <PanelHeading title="Route map" description={`${selectedRoute.truckId} · ${selectedRoute.stops.length} planned stops`}
            action={<button className="analytics-button" onClick={() => { selectTruck(selectedRoute.truckId); onOpenMap() }}><Map size={15} /> Open city map</button>} />
          <figure><CityPreview city={city} snapshot={run.snapshot} flat routes={[selectedRoute]} /></figure>
          <div className="routes-map-footer">
            <span><i className="analytics-dot" style={{ backgroundColor: truckColor(selectedRoute.truckId) }} />{selectedRoute.truckId} route</span>
            <span>{formatInteger(selectedRoute.plannedLoadL)} L planned · {formatInteger(selectedRoute.reservedLoadL)} L reserved</span>
          </div>
        </section>

        <section className="analytics-panel analytics-panel-content">
          <PanelHeading title={`${selectedRoute.truckId} itinerary`} description={`Depot start and return · ${formatNumber(selectedRoute.durationMinutes)} min estimated`} />
          <div className="routes-itinerary-summary">
            <span>{formatInteger(selectedRoute.reservedLoadL)} / {formatInteger(selectedSpec.capacityL)} L reserved</span>
            <progress aria-label="Reserved truck capacity" value={selectedRoute.reservedLoadL} max={selectedSpec.capacityL} />
          </div>
          <div className="routes-stop-scroll">
            <ol className="routes-stops">
              {selectedRoute.stops.map((stop, index) => <li key={stop.binId}>
                <span className="routes-stop-index">{index + 1}</span>
                <div>
                  <button className="analytics-link" aria-label={`Inspect stop ${stop.binId}`}
                    onClick={() => { selectTruck(selectedRoute.truckId); onInspectBin(stop.binId) }}>{stop.binId}</button>
                  <small>{formatTime(stop.arrivalMinute)} · {stop.serviceMinutes} min service</small>
                </div>
                <strong>{formatNumber(stop.plannedPickupL)} L</strong>
              </li>)}
            </ol>
          </div>
        </section>
      </div> : <section className="analytics-panel">
        <Empty icon={<Waypoints size={22} />} title="No feasible collection routes">
          {plan.unassignedBinIds.length > 0 ? 'Review the unassigned bins for capacity or shift constraints.' : 'No bins meet this policy’s dispatch criteria.'}
        </Empty>
      </section>}

      {plan.unassignedBinIds.length > 0 && <section className="analytics-panel analytics-panel-content">
        <PanelHeading title={plan.policy === 'adaptive' ? 'Unassigned urgent bins' : 'Unassigned bins'}
          description="Review every stop the fleet could not schedule in this dispatch."
          action={<Badge tone="warning">{plan.unassignedBinIds.length} unassigned</Badge>} />
        <ul className="routes-unassigned">
          {plan.unassignedBinIds.map((binId) => <li key={binId}>
            <div>
              <button className="analytics-link" aria-label={`Inspect unassigned ${binId}`} onClick={() => onInspectBin(binId)}>{binId}</button>
              <p>{plan.unassignedReasons[binId]}</p>
              {forecasts[binId]?.reasons[0] && <small>{forecasts[binId].reasons[0]}</small>}
            </div>
          </li>)}
        </ul>
      </section>}
    </> : <section className="analytics-panel">
      <Empty icon={<RouteIcon size={23} />} title="Ready to preview a route">Choose a collection policy and preview routes to see truck assignments, estimated loads, and arrival times.</Empty>
    </section>}

    <section className="analytics-panel analytics-panel-content">
      <PanelHeading title="Completed shifts" description="Recorded routes with travel and service playback."
        action={<Badge><Clock3 size={12} /> Simulation history</Badge>} />
      {history.length > 0 ? <div className="routes-history">
        {history.map((timeline) => <article className="routes-history-row" key={timeline.id}>
          <span className="routes-truck-icon" style={{ color: truckColor(timeline.route.truckId) }}><Truck size={17} aria-hidden="true" /></span>
          <div>
            <strong>{timeline.route.truckId}</strong>
            <p>{formatTime(timeline.startMinute)} · {timeline.route.stops.length} stops · {formatPrecise(timeline.route.distanceKm)} km</p>
          </div>
          <button aria-label={`Replay route ${timeline.route.truckId}`} className="analytics-button"
            onClick={() => startReplay(timeline)}><Play size={14} /> Replay route</button>
        </article>)}
      </div> : <Empty icon={<Truck size={22} />} title="No completed shifts yet">Advance the simulation through a dispatch and depot return to record a replay.</Empty>}
    </section>
  </section>
}
