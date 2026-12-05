// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_CITY_SEED, DEFAULT_SCENARIO, FESTIVAL } from '../../domain/config'
import { createCity, createDemandTape, runComparison } from '../../engine'
import Comparison, { formatComparisonChange } from './Comparison'

afterEach(cleanup)

describe('comparison controls', () => {
  it('configures scenarios and durations through the shared contract', () => {
    const configure = vi.fn()
    const onRun = vi.fn()
    const { rerender } = render(<Comparison config={DEFAULT_SCENARIO} configure={configure}
      result={null} running={false} runComparison={onRun} />)

    fireEvent.change(screen.getByRole('combobox', { name: 'Comparison scenario' }), { target: { value: 'festival' } })
    expect(configure).toHaveBeenCalledWith({ ...DEFAULT_SCENARIO, name: FESTIVAL.name, events: [FESTIVAL] })

    const festivalConfig = { ...DEFAULT_SCENARIO, name: FESTIVAL.name, events: [FESTIVAL] }
    rerender(<Comparison config={festivalConfig} configure={configure}
      result={null} running={false} runComparison={onRun} />)
    fireEvent.change(screen.getByRole('combobox', { name: 'Comparison duration' }), { target: { value: '14' } })
    expect(configure).toHaveBeenLastCalledWith({ ...festivalConfig, durationDays: 14 })
    fireEvent.change(screen.getByRole('combobox', { name: 'Festival district' }), { target: { value: 'commercial' } })
    expect(configure).toHaveBeenLastCalledWith({ ...festivalConfig, events: [{ ...FESTIVAL, districtId: 'commercial' }] })

    fireEvent.click(screen.getByRole('button', { name: 'Run comparison' }))
    expect(onRun).toHaveBeenCalledOnce()
  })

  it('preserves advantages, disadvantages, zero and undefined baselines in output', () => {
    expect(formatComparisonChange(18.76)).toBe('−18.8%')
    expect(formatComparisonChange(-15.42)).toBe('+15.4%')
    expect(formatComparisonChange(-.001)).toBe('<0.1% higher')
    expect(formatComparisonChange(.001)).toBe('<0.1% lower')
    expect(formatComparisonChange(0)).toBe('0%')
    expect(formatComparisonChange(null)).toBe('N/A')
  })

  it('labels every result cell and downloads the totals as CSV', async () => {
    const city = createCity(DEFAULT_CITY_SEED)
    const config = { ...DEFAULT_SCENARIO, durationDays: 1 }
    const result = runComparison(city, config, createDemandTape(city, config))
    const createObjectURL = vi.fn<(blob: Blob) => string>(() => 'blob:comparison')
    const revokeObjectURL = vi.fn()
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL }))
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    render(<Comparison config={config} configure={vi.fn()} result={result} running={false} runComparison={vi.fn()} />)

    const row = screen.getByRole('rowheader', { name: 'Estimated tailpipe CO₂' }).closest('tr')
    expect(row?.querySelectorAll('td[data-label]')).toHaveLength(3)
    fireEvent.click(screen.getByRole('button', { name: 'Download CSV' }))
    expect(click).toHaveBeenCalledOnce()
    const blob = createObjectURL.mock.calls[0][0]
    expect(blob.type).toBe('text/csv;charset=utf-8')
    const text = await new Promise<string>((resolve) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.readAsText(blob)
    })
    expect(text).toContain('Estimated tailpipe CO₂,kg,')
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:comparison')
    click.mockRestore()
    vi.unstubAllGlobals()
  })
})
