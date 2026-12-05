import { useRef, useState, type FormEvent } from 'react'
import { BookOpen, Check, Fuel, RotateCcw, Save, Truck } from 'lucide-react'
import { DEFAULT_ASSUMPTIONS } from '../../domain/config'
import type { DemandAssumptions, OperatingAssumptions } from '../../domain/model'
import { ASSUMPTION_RANGES, DEMAND_RANGES, WHOLE_NUMBER_ASSUMPTIONS, validAssumptionValue, validAssumptions, validDemandAssumptions } from '../../domain/validation'
import type { SettingsProps } from '../../domain/views'
import { Badge, PageHeading, PanelHeading, formatClock, formatCurrency, formatPrecise } from '../overview/analytics-ui'
import SourceTransparency from './SourceTransparency'
import './settings.css'

interface SettingField {
  name: keyof OperatingAssumptions
  label: string
  unit: string
  step: string
}

const costFields: readonly SettingField[] = [
  { name: 'fuelLPerKm', label: 'Fuel use', unit: 'L / km', step: 'any' },
  { name: 'emissionsKgPerL', label: 'Tailpipe emissions factor', unit: 'kg CO₂ / L', step: 'any' },
  { name: 'fuelPricePerL', label: 'Fuel price', unit: 'CAD / L', step: 'any' },
  { name: 'laborCostPerHour', label: 'Labor cost', unit: 'CAD / h', step: 'any' },
]
const fleetFields: readonly SettingField[] = [
  { name: 'truckCapacityL', label: 'Truck capacity', unit: 'L', step: 'any' },
  { name: 'truckSpeedKmh', label: 'Truck speed', unit: 'km / h', step: 'any' },
  { name: 'serviceMinutes', label: 'Service duration', unit: 'min / stop', step: '1' },
  { name: 'maxRouteMinutes', label: 'Maximum shift', unit: 'min', step: '1' },
]
const fields = [...costFields, ...fleetFields]

function AssumptionsForm({ assumptions, updateAssumptions, error }: Pick<SettingsProps, 'assumptions' | 'updateAssumptions' | 'error'>) {
  const [draft, setDraft] = useState(() => Object.fromEntries(fields.map(({ name }) => [name, String(assumptions[name])])))
  const [attempted, setAttempted] = useState(false)
  const values = Object.fromEntries(fields.map(({ name }) => [name, draft[name].trim() === '' ? null : Number(draft[name])]))
  const changed = fields.some(({ name }) => values[name] !== assumptions[name])
  const valid = validAssumptions(values)
  const invalid = fields.filter(({ name }) => !validAssumptionValue(name, values[name]))
  const draftMessage = attempted && !valid
    ? `Enter a value within the range shown for ${invalid.map(({ label }) => label).join(', ')}.` : null
  const form = useRef<HTMLFormElement>(null)

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setAttempted(true)
    if (valid) updateAssumptions(values)
    else form.current?.querySelector<HTMLInputElement>(`input[name="${invalid[0]?.name}"]`)?.focus()
  }

  function fieldGroup(group: readonly SettingField[]) {
    return <div className="analytics-form-fields">
      {group.map(({ name, label, unit, step }) => {
        const [minimum, maximum] = ASSUMPTION_RANGES[name]
        return <label className="analytics-label" key={name}>{label}
          <div className="settings-input-group">
            <input className="analytics-input" type="number" name={name} min={minimum} max={maximum} step={step} required
              value={draft[name]} aria-label={label} aria-describedby={`settings-range-${name}`}
              aria-invalid={attempted && !validAssumptionValue(name, values[name]) ? true : undefined}
              onChange={(event) => setDraft({ ...draft, [name]: event.target.value })} />
            <span aria-hidden="true">{unit}</span>
          </div>
          <small id={`settings-range-${name}`} className="analytics-small">
            {minimum}–{maximum} {unit}{WHOLE_NUMBER_ASSUMPTIONS.includes(name) ? ', whole numbers' : ''}
          </small>
        </label>
      })}
    </div>
  }

  // The app validates with the shared engine rules and names each invalid field, so native browser bubbles are off.
  return <form ref={form} className="settings-form" onSubmit={submit} noValidate>
    <div className="analytics-split">
      <section className="analytics-panel analytics-panel-content">
        <PanelHeading title="Fuel, emissions, and cost" description="Factors for estimated operating impact."
          action={<span className="settings-icon" aria-hidden="true"><Fuel size={17} /></span>} />
        {fieldGroup(costFields)}
      </section>
      <section className="analytics-panel analytics-panel-content">
        <PanelHeading title="Fleet operations" description="Shared fleet constraints for both collection strategies."
          action={<span className="settings-icon" aria-hidden="true"><Truck size={17} /></span>} />
        {fieldGroup(fleetFields)}
      </section>
    </div>
    <div className="settings-actions">
      <div>
        <p className="analytics-small" role="status">{changed
          ? 'Applying changes restarts the simulated run with these assumptions.'
          : <><Check size={13} aria-hidden="true" /> Current assumptions are active.</>}</p>
        {(error || draftMessage) && <p className="settings-error" role="alert">{error ?? draftMessage}</p>}
      </div>
      <div className="settings-action-buttons">
        <button className="analytics-button" type="button" onClick={() => {
          setAttempted(false)
          setDraft(Object.fromEntries(fields.map(({ name }) => [name, String(DEFAULT_ASSUMPTIONS[name])])))
        }}><RotateCcw size={14} /> Restore defaults</button>
        <button className="analytics-button primary" type="submit" disabled={!changed}><Save size={14} /> Apply assumptions</button>
      </div>
    </div>
  </form>
}

const demandLabels: Record<keyof DemandAssumptions, string> = {
  binCapacityL: 'Modeled bin capacity (L)', startingFillScale: 'Starting fill multiplier',
  rateScale: 'Generation rate multiplier', hourlyVariation: 'Hourly variation scale', weekendMultiplier: 'Weekend demand multiplier',
}

function DemandSettings({ demandAssumptions, updateDemandAssumptions }: {
  demandAssumptions: DemandAssumptions; updateDemandAssumptions: (values: DemandAssumptions) => void
}) {
  const names = Object.keys(demandLabels) as (keyof DemandAssumptions)[]
  const [draft, setDraft] = useState(() => Object.fromEntries(names.map((key) => [key, String(demandAssumptions[key])])))
  const values = Object.fromEntries(names.map((key) => [key, draft[key] === '' ? NaN : Number(draft[key])]))
  const valid = validDemandAssumptions(values)
  return <form onSubmit={(event) => {
    event.preventDefault()
    if (valid) updateDemandAssumptions(values)
  }}>
    <div className="analytics-form-fields">
      {names.map((key) => <label className="analytics-label" key={key}>{demandLabels[key]}
        <input className="analytics-input" type="number" step="any" min={DEMAND_RANGES[key][0]} max={DEMAND_RANGES[key][1]}
          value={draft[key]} required onChange={(event) => setDraft({ ...draft, [key]: event.target.value })} />
      </label>)}
    </div>
    <button type="submit" className="analytics-button" disabled={!valid || names.every((name) => values[name] === demandAssumptions[name])}>Apply demand assumptions</button>
  </form>
}

export default function Settings({ assumptions, updateAssumptions, error, city, dispatchMinuteOfDay, updateDispatchMinute,
  demandAssumptions, updateDemandAssumptions }: SettingsProps) {
  return <section className="analytics-page settings-page" aria-label="Settings and Methodology">
    <PageHeading title="Settings and Methodology" description="Configure the operating model and inspect how estimates are calculated."
      action={<Badge tone="accent"><BookOpen size={13} /> Simulation model</Badge>} />

    <nav className="section-links" aria-label="Settings sections">
      <button onClick={()=>document.getElementById('operating-defaults')?.scrollIntoView()}>Operating costs and fleet</button>
      <button onClick={()=>document.getElementById('toronto-settings')?.scrollIntoView()}>Toronto assumptions</button>
      <button onClick={()=>document.getElementById('impact-calculations')?.scrollIntoView()}>Impact methodology</button>
    </nav>
    <div id="operating-defaults"><AssumptionsForm key={fields.map(({ name }) => assumptions[name]).join('|')}
      assumptions={assumptions} updateAssumptions={updateAssumptions} error={error} /></div>

    <section id="toronto-settings" className="analytics-panel analytics-panel-content toronto-assumptions">
      <PanelHeading title="Toronto operating assumptions" description="Applies to both policies. Changes restart the simulated run." />
      <label className="analytics-label">Modeled dispatch time (Toronto)
        <input className="analytics-input" type="time" value={formatClock(dispatchMinuteOfDay)}
          onChange={(event) => {
            if (!event.target.value) return
            const [hour, minute] = event.target.value.split(':').map(Number)
            updateDispatchMinute(hour * 60 + minute)
          }} />
      </label>
      <DemandSettings key={Object.values(demandAssumptions).join('|')}
        demandAssumptions={demandAssumptions} updateDemandAssumptions={updateDemandAssumptions} />
    </section>

    <SourceTransparency city={city} />

    <section id="impact-calculations" className="analytics-panel analytics-panel-content">
      <PanelHeading title="Impact calculations" description="Charts and live metrics share these formulas and the same simulation ledger." />
      <dl className="settings-calculations">
        <div><dt>Completed distance</dt><dd>Sum of completed road-leg lengths in kilometers.</dd></div>
        <div><dt>Estimated fuel</dt><dd>Completed distance × {formatPrecise(assumptions.fuelLPerKm)} L/km.</dd></div>
        <div><dt>Estimated tailpipe CO₂</dt><dd>Estimated fuel × {formatPrecise(assumptions.emissionsKgPerL)} kg CO₂/L.</dd></div>
        <div><dt>Estimated operating cost</dt><dd>Estimated fuel × {formatCurrency(assumptions.fuelPricePerL)}/L plus modeled operating hours × {formatCurrency(assumptions.laborCostPerHour)}/h. Currency is CAD.</dd></div>
        <div><dt>Percentage change</dt><dd>100 × (adaptive − traditional) ÷ traditional, so −8% means the adaptive value is 8% lower. N/A indicates a zero baseline.</dd></div>
        <div><dt>Waste balance</dt><dd>Starting volume plus generated waste equals collected waste, rejected overflow, and final stored volume.</dd></div>
      </dl>
    </section>

    <section className="analytics-panel analytics-panel-content">
      <PanelHeading title="Simulation methodology" />
      <div className="settings-methodology">
        <details>
          <summary>Demand and forecasts</summary>
          <p>Seeded hourly demand accounts for district, waste type, time of day, and scenario events. Forecasts estimate the current generation rate with a weighted average of past observations and account for announced demand events. Full bins have zero time remaining. Missing rate estimates use a starting assumption.</p>
        </details>
        <details>
          <summary>Collection planning</summary>
          <p>The fixed schedule follows a geographic collection order and rotates coverage when needed. WasteWise ranks eligible bins by urgency, checks feasible truck assignments using shortest road paths, and improves the stop order with bounded 2-opt. Each dispatch reserves full bin capacity and ends at the depot within the shift limit. At 10:00 each day, WasteWise can also send the reserve truck, TRK-03, on a response run to bins forecast to overflow before the evening shift. It goes only when at least one bin is at risk. The fixed schedule has nothing due at that time, so its reserve truck stays at the depot.</p>
        </details>
        <details>
          <summary>Fair comparisons</summary>
          <p>Traditional and adaptive runs share city geometry, bin starting levels, the same three trucks, fleet assumptions, dispatch windows, and the same demand tape. Each run records its own pickups, overflow, distance, and working time. Comparison results show both efficiency and service quality.</p>
        </details>
        <details open>
          <summary>Model scope</summary>
          <p>Toronto roads and receptacle locations use municipal records. All operations use modeled assumptions. Estimated costs cover fuel and modeled labor. Tailpipe CO₂ covers modeled fuel combustion.</p>
        </details>
      </div>
    </section>
  </section>
}
