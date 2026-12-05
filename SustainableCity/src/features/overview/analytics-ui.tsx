import type { ReactNode } from 'react'
import { DAY_MINUTES } from '../../domain/config'
import './analytics.css'

const compactNumber = new Intl.NumberFormat('en-CA', { maximumFractionDigits: 0 })
const decimalNumber = new Intl.NumberFormat('en-CA', { maximumFractionDigits: 1 })
const preciseNumber = new Intl.NumberFormat('en-CA', { maximumFractionDigits: 2 })
const currency = new Intl.NumberFormat('en-CA', {
  style: 'currency',
  currency: 'CAD',
  maximumFractionDigits: 2,
})

export const formatInteger = (value: number) => compactNumber.format(value)
export const formatNumber = (value: number) => decimalNumber.format(value)
export const formatPrecise = (value: number) => preciseNumber.format(value)
export const formatCurrency = (value: number) => currency.format(value)
export const formatPercent = (fraction: number) => `${formatInteger(fraction * 100)}%`
export const formatClock = (minute: number) => {
  const hours = Math.floor(minute % DAY_MINUTES / 60)
  const minutes = Math.floor(minute % 60)
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
}
export const formatTime = (minute: number) => `Day ${Math.floor(minute / DAY_MINUTES) + 1} · ${formatClock(minute)}`

export function PageHeading({ title, description, action }: {
  title: string
  description: string
  action?: ReactNode
}) {
  return <div className="analytics-heading">
    <div>
      <h1>{title}</h1>
      <p>{description}</p>
    </div>
    {action}
  </div>
}

export function PanelHeading({ title, description, action }: {
  title: string
  description?: string
  action?: ReactNode
}) {
  return <div className="analytics-panel-heading">
    <div>
      <h2>{title}</h2>
      {description && <p>{description}</p>}
    </div>
    {action}
  </div>
}

export function Metric({ icon, label, value, unit, detail, tone }: {
  icon: ReactNode
  label: string
  value: ReactNode
  unit?: string
  detail: string
  tone?: 'warning' | 'critical' | 'accent'
}) {
  return <article className={`analytics-panel analytics-metric ${tone ?? ''}`}>
    <div className="analytics-metric-label"><span aria-hidden="true">{icon}</span>{label}</div>
    <strong>{value}{unit && <small>{unit}</small>}</strong>
    <p>{detail}</p>
  </article>
}

export function Empty({ icon, title, children }: { icon?: ReactNode; title: string; children: ReactNode }) {
  return <div className="analytics-empty">
    {icon && <span className="analytics-empty-icon" aria-hidden="true">{icon}</span>}
    <strong>{title}</strong>
    <p>{children}</p>
  </div>
}

export function Badge({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'accent' | 'warning' | 'critical' }) {
  return <span className={`analytics-badge ${tone}`}>{children}</span>
}
