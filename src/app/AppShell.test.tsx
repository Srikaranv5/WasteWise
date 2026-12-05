// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import AppShell from './AppShell'

afterEach(cleanup)

it('exposes navigation and virtual clock controls to assistive technology', () => {
  const navigate = vi.fn()
  const step = vi.fn()
  render(<AppShell page="overview" navigate={navigate} cityName="Harbor City" minute={1_440}
    playing={false} speed={1} scenario="standard" scenarioChanged={vi.fn()} livePolicy="adaptive" policyChanged={vi.fn()} hasEnded={false} togglePlaying={vi.fn()}
    changeSpeed={vi.fn()} step={step} reset={vi.fn()} startDemo={vi.fn()}>
    <h1>Operations overview</h1>
  </AppShell>)
  expect(screen.getByRole('link', { name: 'Overview' })).toHaveAttribute('aria-current', 'page')
  expect(screen.getByLabelText('Day 2, 00:00')).toBeVisible()
  fireEvent.click(screen.getByRole('link', { name: 'Digital Twin' }))
  expect(navigate).toHaveBeenCalledWith('twin')
  fireEvent.click(screen.getByRole('button', { name: 'Step simulation one hour' }))
  expect(step).toHaveBeenCalledOnce()
})
