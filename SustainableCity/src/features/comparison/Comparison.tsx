import { useMemo, useState } from 'react'
import { ChartNoAxesCombined, Download, Equal, FlaskConical, Gauge, Play, Sparkles } from 'lucide-react'
import {
  Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { cityDemandEvent, DAY_MINUTES, FESTIVAL } from '../../domain/config'
import type { ComparisonResult, DemandEvent, DistrictKind, SustainabilityMetrics } from '../../domain/model'
import type { ComparisonProps } from '../../domain/views'
import { Badge, Empty, PageHeading, PanelHeading, formatClock, formatNumber, formatPrecise } from '../overview/analytics-ui'
import { comparisonMetrics, comparisonCsv, comparisonFileName, type MetricDefinition } from './comparisonMetrics'
import './comparison.css'

const traditionalColor = '#8ca6bf'
const adaptiveColor = '#34d399'
const tooltipStyle = { backgroundColor: '#12212b', borderColor: '#385065', color: '#f1f5f9', borderRadius: 8 }
const districts: Record<DistrictKind, string> = {
  recreational: 'Recreational', residential: 'Residential', commercial: 'Commercial', downtown: 'Downtown', industrial: 'Industrial',
}

function metricValue(metric: MetricDefinition, value: number | undefined) {
  if (value === undefined) return 'N/A'
  const formatted = metric.format(value)
  return metric.unit && metric.unit !== 'CAD' ? `${formatted} ${metric.unit}` : formatted
}

export function formatComparisonChange(reduction: number | null | undefined) {
  if (reduction == null) return 'N/A'
  if (reduction === 0) return '0%'
  if (Math.abs(reduction) < 0.1) return `<0.1% ${reduction > 0 ? 'lower' : 'higher'}`
  return `${reduction > 0 ? '−' : '+'}${formatNumber(Math.abs(reduction))}%`
}

function changeTone(reduction: number | null | undefined, metric: MetricDefinition) {
  if (!reduction || !metric.smallerIsBetter) return 'neutral'
  return reduction > 0 ? 'accent' : 'warning'
}

function downloadComparison(result: ComparisonResult) {
  const url = URL.createObjectURL(new Blob([comparisonCsv(result)], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = comparisonFileName(result)
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}

function comparisonSummary(traditional: number, adaptive: number, unit: string) {
  const difference = Math.abs(traditional - adaptive)
  if (difference < 0.005) return 'Both strategies recorded the same result.'
  return `Adaptive collection recorded ${formatPrecise(difference)} ${unit} ${adaptive < traditional ? 'less' : 'more'}.`
}

export default function Comparison({ city, config, configure, result, running, runComparison }: ComparisonProps) {
  const [metricKey, setMetricKey] = useState<keyof SustainabilityMetrics>('distanceKm')
  const metrics = comparisonMetrics(result)
  const chartMetric = metrics.find((metric) => metric.key === metricKey) ?? metrics[0]
  const displayedKey = chartMetric.key
  const eventDefault = city ? cityDemandEvent(city) : FESTIVAL
  const event = config.events.find((candidate) => candidate.id === eventDefault.id)
  const geographic = city?.metadata !== undefined
  const districtOptions = geographic ? city.districts.map(({ id, name }) => [id, name] as const) : Object.entries(districts)
  const series = useMemo(() => {
    if (!result) return []
    const byMinute = new Map<number, { minute: number; adaptive?: number; traditional?: number }>()
    for (const point of result.traditionalSeries) {
      byMinute.set(point.minute, { minute: point.minute, traditional: point.metrics[displayedKey] })
    }
    for (const point of result.adaptiveSeries) {
      byMinute.set(point.minute, { ...byMinute.get(point.minute), minute: point.minute, adaptive: point.metrics[displayedKey] })
    }
    return [...byMinute.values()].sort((first, second) => first.minute - second.minute)
  }, [result, displayedKey])

  function configureEvent(updated: DemandEvent) {
    configure({ ...config, events: config.events.map((candidate) => candidate.id === updated.id ? updated : candidate) })
  }
  function selectScenario(hasFestival: boolean) {
    const otherEvents = config.events.filter((candidate) => candidate.id !== eventDefault.id)
    configure({
      ...config,
      name: hasFestival ? eventDefault.name : 'Standard operations',
      events: hasFestival ? [...otherEvents, event ?? eventDefault] : otherEvents,
    })
  }

  return <section className="analytics-page comparison-page" aria-label="Strategy Comparison">
    <PageHeading title="Strategy Comparison" description="Compare two collection policies against identical simulated demand."
      action={<Badge tone="accent"><FlaskConical size={13} /> Paired simulation</Badge>} />

    <section className="analytics-panel analytics-panel-content comparison-config">
      <PanelHeading title="Comparison setup" description={geographic
        ? `Both policies share the directed road network, initial fill, fleet, and public litter service requirements. ${formatClock(config.dispatchMinuteOfDay)} Toronto time is modeled.`
        : `Both strategies share initial fill, fleet, road network, and a daily ${formatClock(config.dispatchMinuteOfDay)} dispatch window.`} />
      <div className="comparison-controls">
        <label className="analytics-label">Comparison scenario
          <select className="analytics-select" value={event ? 'festival' : 'standard'} disabled={running}
            onChange={(change) => selectScenario(change.target.value === 'festival')}>
            <option value="standard">Standard operations</option>
            <option value="festival">{eventDefault.name}</option>
          </select>
        </label>
        <label className="analytics-label">Comparison duration
          <select className="analytics-select" value={config.durationDays} disabled={running}
            onChange={(change) => configure({ ...config, durationDays: Number(change.target.value) })}>
            {[...new Set([1, 3, 7, 14, config.durationDays])].sort((a, b) => a - b).map((days) => (
              <option key={days} value={days}>{days} simulated {days === 1 ? 'day' : 'days'}</option>
            ))}
          </select>
        </label>
        <button className="analytics-button primary" disabled={running} onClick={runComparison}>
          <Play size={15} aria-hidden="true" />{running ? 'Running comparison…' : 'Run comparison'}
        </button>
      </div>
      {event && <fieldset className="comparison-event" disabled={running}>
        <legend><Sparkles size={14} /> {geographic ? 'Modeled event demand' : 'Festival demand'}</legend>
        <label className="analytics-label">{geographic ? 'Event district' : 'Festival district'}
          <select className="analytics-select" value={event.districtId} onChange={(change) => {
            const districtId = Object.keys(districts).find((id): id is DistrictKind => id === change.target.value && id in districts)
            if (districtId) configureEvent({ ...event, districtId })
          }}>
            {districtOptions.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <label className="analytics-label">{geographic ? 'Event starts on day 1' : 'Festival starts on day 1'}
          <input className="analytics-input" type="time" step={900} value={formatClock(event.startMinute)}
            onChange={(change) => {
              const [hours, minutes] = change.target.value.split(':').map(Number)
              const startMinute = hours * 60 + minutes
              if (Number.isInteger(startMinute)) configureEvent({
                ...event, startMinute, endMinute: startMinute + event.endMinute - event.startMinute,
              })
            }} />
        </label>
        <label className="analytics-label">{geographic ? 'Event duration' : 'Festival duration'} <span className="comparison-field-value">{formatNumber((event.endMinute - event.startMinute) / 60)} h</span>
          <input className="comparison-range" type="range" min={1} max={48} step={1}
            aria-label={geographic ? 'Event duration' : 'Festival duration'} aria-valuetext={`${(event.endMinute - event.startMinute) / 60} hours`}
            value={(event.endMinute - event.startMinute) / 60}
            onChange={(change) => configureEvent({ ...event, endMinute: event.startMinute + 60 * change.target.valueAsNumber })} />
        </label>
        <label className="analytics-label">Demand multiplier <span className="comparison-field-value">{formatNumber(event.multiplier)}×</span>
          <input className="comparison-range" type="range" min={1.1} max={5} step={0.1}
            aria-label="Demand multiplier" aria-valuetext={`${formatNumber(event.multiplier)} times`}
            value={event.multiplier} onChange={(change) => configureEvent({ ...event, multiplier: change.target.valueAsNumber })} />
        </label>
      </fieldset>}
    </section>

    {running ? <section className="analytics-panel" aria-busy="true" aria-live="polite">
      <Empty icon={<Gauge size={22} />} title="Running both strategies">The engine is generating demand and simulating both collections.</Empty>
    </section> : result ? <>
      <section className="analytics-panel analytics-panel-content comparison-result" aria-label="Comparison results">
        <PanelHeading title="Comparison results" description={`${result.config.name} · ${result.config.durationDays} simulated days · demand seed ${result.config.demandSeed}`}
          action={<Badge>Simulated results</Badge>} />
        {result.dataset && <p className="analytics-small">{result.dataset.regionName} public litter pilot. Read operating cost and overflow alongside missed required collections and unassigned urgent bins.</p>}
        <div className="comparison-summary">
          {[metrics[0], metrics[3], metrics[4]].map((metric) => <article className="comparison-summary-item" key={metric.key}>
            <span>{metric.label}</span>
            <strong>{metricValue(metric, result.adaptive[metric.key])}</strong>
            <Badge tone={changeTone(result.differences[metric.key], metric)}>{formatComparisonChange(result.differences[metric.key])} vs fixed schedule</Badge>
            {metric.key === 'overflowL' && <p className="analytics-small">{comparisonSummary(result.traditional.overflowL, result.adaptive.overflowL, 'L of overflow')}</p>}
          </article>)}
        </div>
      </section>

      <section className="analytics-panel analytics-panel-content comparison-charts">
        <PanelHeading title="Performance charts" description="Inspect totals and time series for the same metric."
          action={<label className="analytics-label">Chart metric
            <select className="analytics-select" value={displayedKey} onChange={(change) => {
              const match = metrics.find((metric) => metric.key === change.target.value)
              if (match) setMetricKey(match.key)
            }}>
              {metrics.map((metric) => <option value={metric.key} key={metric.key}>{metric.label}</option>)}
            </select>
          </label>} />
        <div className="analytics-legend comparison-chart-legend">
          <span><i className="analytics-dot" style={{ backgroundColor: traditionalColor }} /> Traditional fixed schedule</span>
          <span><i className="analytics-dot" style={{ backgroundColor: adaptiveColor }} /> WasteWise adaptive</span>
        </div>
        <div className="analytics-split">
          <div>
            <h3>Total {chartMetric.label.charAt(0).toLowerCase() + chartMetric.label.slice(1)}{chartMetric.unit && ` (${chartMetric.unit})`}</h3>
            <div className="analytics-chart analytics-chart-tall" aria-label={`Bar chart for ${chartMetric.label}`}>
              <ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{ width: 240, height: 230 }}>
                <BarChart data={[{ metric: chartMetric.label, traditional: result.traditional[displayedKey], adaptive: result.adaptive[displayedKey] }]}
                  margin={{ top: 8, right: 8, left: -10, bottom: 10 }} barGap={10} barSize={46}>
                  <CartesianGrid stroke="#293b48" strokeDasharray="4 4" vertical={false} />
                  <XAxis dataKey="metric" hide />
                  <YAxis tick={{ fill: '#a0abbc', fontSize: 11 }} tickLine={false} axisLine={false} />
                  <Tooltip cursor={{ fill: '#243847' }} contentStyle={tooltipStyle}
                    formatter={(value) => metricValue(chartMetric, Number(value))} />
                  <Bar name="Traditional" dataKey="traditional" fill={traditionalColor} radius={[4, 4, 0, 0]} isAnimationActive={false} />
                  <Bar name="WasteWise adaptive" dataKey="adaptive" fill={adaptiveColor} radius={[4, 4, 0, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
          <div>
            <h3>Change over time</h3>
            <div className="analytics-chart analytics-chart-tall" aria-label={`Time series for ${chartMetric.label}`}>
              <ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{ width: 240, height: 230 }}>
                <LineChart data={series} margin={{ top: 8, right: 10, left: -7, bottom: 4 }}>
                  <CartesianGrid stroke="#293b48" strokeDasharray="4 4" vertical={false} />
                  <XAxis dataKey="minute" type="number" domain={[0, result.durationMinutes]}
                    tickFormatter={(minute: number) => `${formatNumber(minute / DAY_MINUTES)} d`}
                    tick={{ fill: '#a0abbc', fontSize: 11 }} tickLine={false} axisLine={false} minTickGap={14} />
                  <YAxis tick={{ fill: '#a0abbc', fontSize: 11 }} tickLine={false} axisLine={false} />
                  <Tooltip contentStyle={tooltipStyle}
                    formatter={(value) => metricValue(chartMetric, Number(value))}
                    labelFormatter={(minute) => `${formatNumber(Number(minute) / DAY_MINUTES)} days elapsed`} />
                  <Line name="Traditional" dataKey="traditional" stroke={traditionalColor} strokeWidth={2}
                    dot={false} strokeDasharray="5 4" isAnimationActive={false} />
                  <Line name="WasteWise adaptive" dataKey="adaptive" stroke={adaptiveColor} strokeWidth={2}
                    dot={false} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </section>

      <section className="analytics-panel analytics-panel-content">
        <PanelHeading title="Policy totals" description="Negative changes mean lower adaptive values. N/A indicates a zero traditional baseline."
          action={<button type="button" className="analytics-button" onClick={() => downloadComparison(result)}>
            <Download size={14} aria-hidden="true" /> Download CSV
          </button>} />
        <div className="analytics-table-scroll comparison-table">
          {/* Explicit roles keep table semantics when narrow screens restyle rows as cards. */}
          <table className="analytics-table" role="table">
            <thead role="rowgroup"><tr role="row">
              <th scope="col" role="columnheader">Metric</th><th scope="col" role="columnheader">Traditional</th>
              <th scope="col" role="columnheader">WasteWise adaptive</th><th scope="col" role="columnheader">Adaptive change</th>
            </tr></thead>
            <tbody role="rowgroup">
              {metrics.map((metric) => <tr key={metric.key} role="row">
                <th scope="row" role="rowheader">{metric.label}</th>
                <td role="cell" data-label="Traditional">{metricValue(metric, result.traditional[metric.key])}</td>
                <td role="cell" data-label="Adaptive">{metricValue(metric, result.adaptive[metric.key])}</td>
                <td role="cell" data-label="Change"><Badge tone={changeTone(result.differences[metric.key], metric)}>{formatComparisonChange(result.differences[metric.key])}</Badge></td>
              </tr>)}
            </tbody>
          </table>
        </div>
      </section>
    </> : <section className="analytics-panel comparison-empty">
      <Empty icon={<ChartNoAxesCombined size={24} />} title="Run a strategy comparison">The results will show simulated savings and service trade-offs for the same days, fleet, and demand.</Empty>
      <span className="analytics-small"><Equal size={16} aria-hidden="true" /> Shared starting conditions</span>
    </section>}
  </section>
}
