import type { ComparisonResult, SustainabilityMetrics } from '../../domain/model'
import { formatCurrency, formatInteger, formatNumber, formatPrecise } from '../overview/analytics-ui'

export interface MetricDefinition {
  readonly key: keyof SustainabilityMetrics
  readonly label: string
  readonly unit?: string
  readonly smallerIsBetter?: boolean
  readonly format: (value: number) => string
}

/** Rows shown in the policy table, the chart selector, and the CSV export, in display order. */
export const COMPARISON_METRICS: readonly MetricDefinition[] = [
  { key: 'distanceKm', label: 'Distance traveled', unit: 'km', smallerIsBetter: true, format: formatPrecise },
  { key: 'fuelL', label: 'Estimated fuel', unit: 'L', smallerIsBetter: true, format: formatPrecise },
  { key: 'emissionsKg', label: 'Estimated tailpipe CO₂', unit: 'kg', smallerIsBetter: true, format: formatPrecise },
  { key: 'operatingCost', label: 'Estimated operating cost', unit: 'CAD', smallerIsBetter: true, format: formatCurrency },
  { key: 'overflowL', label: 'Overflow volume', unit: 'L', smallerIsBetter: true, format: formatNumber },
  { key: 'overflowBinHours', label: 'Overflow-bin-hours', unit: 'bin-h', smallerIsBetter: true, format: formatNumber },
  { key: 'collectedL', label: 'Waste collected', unit: 'L', format: formatNumber },
  { key: 'stops', label: 'Collection stops', format: formatInteger },
  { key: 'storedL', label: 'Remaining stored waste', unit: 'L', format: formatNumber },
  { key: 'operatingMinutes', label: 'Modeled operating time', unit: 'min', smallerIsBetter: true, format: formatInteger },
  { key: 'generatedL', label: 'Waste generated', unit: 'L', format: formatNumber },
]

const SERVICE_METRICS: readonly MetricDefinition[] = [
  { key: 'missedService', label: 'Missed service requirements', smallerIsBetter: true, format: formatInteger },
  { key: 'unassignedUrgent', label: 'Urgent bins unassigned at dispatch', smallerIsBetter: true, format: formatInteger },
]

export function comparisonMetrics(result: ComparisonResult | null): readonly MetricDefinition[] {
  return result?.traditional.missedService === undefined ? COMPARISON_METRICS : [...COMPARISON_METRICS, ...SERVICE_METRICS]
}

const BYTE_ORDER_MARK = String.fromCharCode(0xfeff)

function csvField(value: string | number): string {
  const text = String(value)
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

function rounded(value: number, digits: number): string {
  return String(Number(value.toFixed(digits)))
}

/**
 * Serializes a comparison as CSV. The change column uses the page's sign convention:
 * negative means the adaptive value is lower than the fixed schedule.
 */
export function comparisonCsv(result: ComparisonResult): string {
  const rows: (string | number)[][] = [
    ['WasteWise strategy comparison', 'Simulated results'],
    ['Scenario', result.config.name],
    ['Duration (simulated days)', result.config.durationDays],
    ['Demand seed', result.config.demandSeed],
    ['City', result.cityId],
    ...(result.dataset ? [
      ['Pilot area', result.dataset.regionName],
      ['Dataset SHA-256', result.dataset.datasetChecksum],
      ['Dataset snapshot', result.dataset.importedAt],
      ['Service profile', 'Public litter receptacles'],
      ['Geography attribution', result.dataset.sources[0]?.attribution ?? 'City of Toronto'],
      ...result.dataset.sources.map((source) => ['Geographic source', source.title, source.sourceUrl, source.licenceUrl]),
    ] : []),
    [],
    ['Metric', 'Unit', 'Traditional fixed schedule', 'WasteWise adaptive', 'Adaptive change (%)'],
    ...comparisonMetrics(result).map((metric) => {
      const reduction = result.differences[metric.key]
      return [
        metric.label, metric.unit ?? 'count',
        rounded(result.traditional[metric.key] ?? 0, 2), rounded(result.adaptive[metric.key] ?? 0, 2),
        reduction == null ? 'N/A' : rounded(reduction === 0 ? 0 : -reduction, 1),
      ]
    }),
  ]
  // The byte order mark lets spreadsheet tools read CO₂ and other non-ASCII labels as UTF-8.
  return BYTE_ORDER_MARK + rows.map((row) => row.map(csvField).join(',')).join('\r\n') + '\r\n'
}

export function comparisonFileName(result: ComparisonResult): string {
  const scenario = result.config.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'scenario'
  return `wastewise-comparison-${scenario}-${result.config.durationDays}d-seed${result.config.demandSeed}.csv`
}
