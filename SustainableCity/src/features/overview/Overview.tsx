import { useMemo } from 'react'
import {
  Activity, ArrowRight, BellRing, Boxes, ChartNoAxesCombined, CircleGauge,
  Fuel, Map, MapPin, Radio, Route, Trash2, TriangleAlert, Truck,
} from 'lucide-react'
import {
  Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { CATEGORY_LABELS, DAY_MINUTES } from '../../domain/config'
import { fillColor, fillFraction } from '../../domain/geometry'
import type { SimulationEvent, WasteCategory } from '../../domain/model'
import type { OverviewProps } from '../../domain/views'
import {
  Badge, Empty, Metric, PageHeading, PanelHeading, formatClock, formatInteger,
  formatNumber, formatPercent, formatPrecise, formatTime,
} from './analytics-ui'
import CityPreview from './CityPreview'
import './overview.css'

const wasteColors: Record<WasteCategory, string> = {
  general: '#36cdac',
  recycling: '#72aefb',
  organic: '#edb864',
}

function activityLabel(event: SimulationEvent): string | null {
  switch (event.type) {
    case 'dispatch':
      return event.truckCount > 0
        ? `${event.truckCount} ${event.truckCount === 1 ? 'truck' : 'trucks'} dispatched`
        : 'Dispatch window completed without routes'
    case 'collection':
      return `${event.truckId} collected ${formatNumber(event.collectedL)} L from ${event.binId}`
    case 'complete':
      return `${event.truckId} completed its route`
    case 'overflow':
      return `${event.binId} rejected ${formatNumber(event.volumeL)} L`
    case 'missed-service':
      return `${event.binId} missed its modeled service requirement`
    case 'demand':
      return `${formatInteger(event.generatedL)} L generated across the city`
    default:
      return null
  }
}

export default function Overview({ city, run, forecasts, metrics, comparison, onInspectBin, onNavigate }: OverviewProps) {
  const { snapshot } = run
  const network = useMemo(() => {
    const bins = city.bins.map((bin) => {
      const volume = snapshot.bins[bin.id]?.fillL ?? 0
      return { ...bin, volume, fill: fillFraction(volume, bin.capacityL), forecast: forecasts[bin.id] }
    })
    const districts = city.districts.map((district) => {
      const members = bins.filter((bin) => bin.districtId === district.id)
      const average = members.reduce((total, bin) => total + bin.fill, 0) / (members.length || 1)
      return { ...district, count: members.length, average }
    })
    const alerts = bins.filter((bin) => bin.forecast?.eligible || bin.fill >= .9)
      .sort((first, second) => {
        const firstEta = first.forecast?.etaFullHours ?? Number.MAX_VALUE
        const secondEta = second.forecast?.etaFullHours ?? Number.MAX_VALUE
        return Number(second.fill >= .9) - Number(first.fill >= .9)
          || firstEta - secondEta || second.fill - first.fill || first.id.localeCompare(second.id)
      })
    const distribution = (['general', 'recycling', 'organic'] as const).map((category) => ({
      name: CATEGORY_LABELS[category],
      volumeL: bins.filter((bin) => bin.category === category).reduce((sum, bin) => sum + bin.volume, 0),
      color: wasteColors[category],
    }))
    return {
      average: bins.reduce((total, bin) => total + bin.fill, 0) / (bins.length || 1),
      critical: bins.filter((bin) => bin.fill >= .9).length,
      eligible: bins.filter((bin) => bin.forecast?.eligible).length,
      districts,
      alerts,
      distribution,
    }
  }, [city, forecasts, snapshot.bins])
  const samples = useMemo(() => run.series.map((point) => ({
    ...point,
    average: point.averageFillFraction * 100,
  })), [run.series])
  const trucks = Object.values(snapshot.trucks)
  const activeTrucks = trucks.filter((truck) => truck.status !== 'idle').length
  const scenarioEvent = run.config.events.find((event) => event.endMinute > snapshot.minute)
  const activities: { event: SimulationEvent; label: string; key: number }[] = []
  for (let index = run.events.length - 1; index >= 0 && activities.length < 5; index -= 1) {
    const event = run.events[index]
    const label = activityLabel(event)
    if (label) activities.push({ event, label, key: index })
  }

  return <section className="analytics-page overview-page" aria-label="Overview">
    <PageHeading title="Operations overview" description="Monitor your simulated waste network and collection activity."
      action={<Badge tone="accent"><Radio size={13} /> Live simulation</Badge>} />

    <div className="analytics-split">
      <section className="analytics-panel overview-map">
        <PanelHeading title="City network" description={`${city.name} · ${city.districts.length} districts`}
          action={<button className="analytics-button" onClick={() => onNavigate('twin')}><Map size={15} /> Open Digital Twin <ArrowRight size={14} /></button>} />
        <figure>
          <CityPreview city={city} snapshot={snapshot} />
          <div className="overview-map-overlay" aria-hidden="true"><MapPin size={13} /> {city.name}</div>
        </figure>
        <div className="overview-map-footer">
          <div className="analytics-legend" aria-label="Bin fill level legend">
            {[['Below 50%', .2], ['50–74%', .6], ['75–89%', .8], ['90%+', .96]].map(([label, fill]) =>
              <span key={label}><i className="analytics-dot" style={{ backgroundColor: fillColor(Number(fill)) }} />{label}</span>)}
          </div>
          <span className="overview-depot"><i aria-hidden="true" /> Depot</span>
        </div>
      </section>

      <section className="analytics-panel analytics-panel-content overview-alerts">
        <PanelHeading title="Collection alerts" description={`${network.eligible} bins eligible for adaptive collection`}
          action={<span className="overview-panel-icon" aria-hidden="true"><BellRing size={17} /></span>} />
        {network.alerts.length > 0 ? <ul className="overview-alert-list">
          {network.alerts.slice(0, 4).map((bin) => {
            const district = city.districts.find((item) => item.id === bin.districtId)
            const eta = bin.forecast?.etaFullHours
            return <li key={bin.id}>
              <button aria-label={`Inspect ${bin.id}`} className="overview-alert-button" onClick={() => onInspectBin(bin.id)}>
                <span className="overview-alert-indicator" style={{ color: fillColor(bin.fill) }} aria-hidden="true"><TriangleAlert size={16} /></span>
                <span><strong>{bin.id}</strong><small>{district?.name ?? bin.districtId}</small></span>
                <span className="overview-alert-reading"><strong>{formatPercent(bin.fill)}</strong><small>{eta === 0 ? 'Full now' : eta == null ? 'ETA unavailable' : `${formatNumber(eta)} h to full`}</small></span>
                <ArrowRight size={14} aria-hidden="true" />
              </button>
            </li>
          })}
        </ul> : <Empty icon={<Activity size={20} />} title="No collection alerts">Eligible and critical bins will appear here as demand changes.</Empty>}
        <div className="overview-scenario">
          <span className="overview-panel-icon" aria-hidden="true"><Activity size={16} /></span>
          <div><strong>{run.config.name}</strong><p>{scenarioEvent
            ? snapshot.minute >= scenarioEvent.startMinute
              ? `${scenarioEvent.name} active · ${formatNumber(scenarioEvent.multiplier)}× demand`
              : `${scenarioEvent.name} starts ${formatTime(scenarioEvent.startMinute)}`
            : 'Standard demand patterns'}</p></div>
        </div>
      </section>
    </div>

    <div className="analytics-metrics">
      <Metric icon={<Boxes size={15} />} label={city.metadata ? 'Modeled targets' : 'Smart bins'} value={formatInteger(city.bins.length)}
        detail={city.metadata ? `${city.metadata.coverage.documentedBins} documented locations` : `${city.districts.length} monitored districts`} />
      <Metric icon={<TriangleAlert size={15} />} label="Critical bins" value={formatInteger(network.critical)} detail="At least 90% full" tone={network.critical > 0 ? 'critical' : undefined} />
      <Metric icon={<CircleGauge size={15} />} label={city.metadata ? 'Simulated average fill' : 'Average fill'}
        value={formatPercent(network.average)} detail={city.metadata ? 'Across modeled receptacles' : 'Across all smart bins'} />
      <Metric icon={<Truck size={15} />} label="Active trucks" value={`${activeTrucks} / ${trucks.length}`} detail="Traveling or servicing a bin" />
      <Metric icon={<Route size={15} />} label="Distance traveled" value={formatPrecise(metrics.distanceKm)} unit="km" detail="Completed road travel" />
      <Metric icon={<Fuel size={15} />} label="Estimated fuel" value={formatPrecise(metrics.fuelL)} unit="L" detail="Modeled fuel consumption" />
      <Metric icon={<Trash2 size={15} />} label="Waste collected" value={formatInteger(metrics.collectedL)} unit="L" detail="Recorded bin pickups" />
      <Metric icon={<TriangleAlert size={15} />} label="Overflow volume" value={formatInteger(metrics.overflowL)} unit="L" detail="Rejected by full bins" tone={metrics.overflowL > 0 ? 'warning' : undefined} />
    </div>

    <div className="analytics-split">
      <section className="analytics-panel analytics-panel-content">
        <PanelHeading title="Bin fill trend" description="Average citywide fill over simulated time" />
        {samples.length > 1 ? <div className="analytics-chart" aria-label="Average bin fill over time">
          <ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{ width: 260, height: 180 }}>
            <AreaChart data={samples} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
              <defs>
                <linearGradient id="overview-fill-gradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#34d399" stopOpacity={.27} />
                  <stop offset="100%" stopColor="#34d399" stopOpacity={.03} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="#293b48" strokeDasharray="4 4" vertical={false} />
              <XAxis dataKey="minute" tickFormatter={(minute: number) => minute < DAY_MINUTES ? formatClock(minute) : `D${Math.floor(minute / DAY_MINUTES) + 1}`}
                axisLine={false} tickLine={false} tick={{ fill: '#a0abbc', fontSize: 11 }} minTickGap={22} />
              <YAxis domain={[0, 100]} unit="%" tick={{ fill: '#a0abbc', fontSize: 11 }} tickLine={false} axisLine={false} />
              <Tooltip contentStyle={{ background: '#12212b', borderColor: '#385065' }}
                wrapperClassName="analytics-chart-tooltip" formatter={(value) => [`${formatNumber(Number(value))}%`, 'Average fill']}
                labelFormatter={(minute) => formatTime(Number(minute))} />
              <Area name="Average fill" dataKey="average" type="linear" stroke="#34d399" strokeWidth={2}
                fill="url(#overview-fill-gradient)" dot={false} isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div> : <Empty icon={<ChartNoAxesCombined size={20} />} title="Waiting for hourly observations">Play or step the simulation to see how bin fill changes.</Empty>}
      </section>

      <section className="analytics-panel analytics-panel-content">
        <PanelHeading title="Waste distribution" description="Current stored volume by waste category" />
        <div className="overview-distribution">
          {network.distribution.some((item) => item.volumeL > 0) ? <div className="overview-donut" aria-label="Stored waste distribution">
            <ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{ width: 110, height: 120 }}>
              <PieChart>
                <Pie data={network.distribution} dataKey="volumeL" nameKey="name" innerRadius="65%" outerRadius="90%"
                  cornerRadius={4} paddingAngle={3} stroke="none" isAnimationActive={false}>
                  {network.distribution.map((item) => <Cell key={item.name} fill={item.color} />)}
                </Pie>
                <Tooltip contentStyle={{ background: '#12212b', borderColor: '#385065' }}
                  formatter={(value) => `${formatInteger(Number(value))} L`} />
              </PieChart>
            </ResponsiveContainer>
          </div> : null}
          <ul className="overview-distribution-legend">
            {network.distribution.map((item) => <li key={item.name}>
              <span><i className="analytics-dot" style={{ backgroundColor: item.color }} />{item.name}</span>
              <strong>{formatInteger(item.volumeL)} L</strong>
            </li>)}
          </ul>
        </div>
      </section>
    </div>

    <div className="analytics-split">
      <section className="analytics-panel analytics-panel-content">
        <PanelHeading title="District breakdown" description="Average fill by district" />
        <ul className="overview-districts">
          {network.districts.map((district) => <li key={district.id}>
            <div><span><i className="analytics-dot" style={{ backgroundColor: district.color }} />{district.name}</span>
              <small>{district.count} bins</small></div>
            <progress aria-label={`${district.name} average fill`} value={district.average} max={1}
              style={{ accentColor: fillColor(district.average) }} />
            <strong>{formatPercent(district.average)}</strong>
          </li>)}
        </ul>
      </section>
      <section className="analytics-panel analytics-panel-content">
        <PanelHeading title="Recent activity" description="From the live simulation ledger" />
        {activities.length > 0 ? <ol className="overview-activity">
          {activities.map(({ event, label, key }) => <li key={key}>
            <span className="overview-panel-icon" aria-hidden="true"><Activity size={13} /></span>
            <div><strong>{label}</strong><small>{formatTime(event.minute)}</small></div>
          </li>)}
        </ol> : <Empty icon={<Activity size={20} />} title="Simulation ready">Start the clock to log waste generation, overflow, and collection activity.</Empty>}
      </section>
    </div>

    {comparison && <section className="analytics-panel analytics-panel-content">
      <PanelHeading title="Latest strategy comparison" description={`${comparison.config.name} · ${comparison.config.durationDays} simulated days`}
        action={<button className="analytics-button" onClick={() => onNavigate('comparison')}>View results <ArrowRight size={14} /></button>} />
      <p className="overview-comparison-copy">
        Adaptive collection traveled <strong>{formatPrecise(comparison.adaptive.distanceKm)} km</strong> and recorded
        <strong> {formatInteger(comparison.adaptive.overflowL)} L</strong> of overflow. Fixed schedules traveled
        <strong> {formatPrecise(comparison.traditional.distanceKm)} km</strong> and recorded
        <strong> {formatInteger(comparison.traditional.overflowL)} L</strong> of overflow.
      </p>
    </section>}
  </section>
}
