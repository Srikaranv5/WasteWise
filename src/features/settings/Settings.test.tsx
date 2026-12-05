// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { DEFAULT_ASSUMPTIONS, TORONTO_DEMAND, TORONTO_DISPATCH_MINUTE } from '../../domain/config'
import type { OperatingAssumptions } from '../../domain/model'
import { torontoCity } from '../../test-fixtures/toronto'
import Settings from './Settings'

afterEach(cleanup)

function renderSettings(assumptions: OperatingAssumptions, updateAssumptions: (values: OperatingAssumptions) => void) {
  return render(<Settings city={torontoCity} assumptions={assumptions} updateAssumptions={updateAssumptions} error={null}
    dispatchMinuteOfDay={TORONTO_DISPATCH_MINUTE} updateDispatchMinute={vi.fn()}
    demandAssumptions={TORONTO_DEMAND} updateDemandAssumptions={vi.fn()} />)
}

it('applies valid operating assumptions and restores default values', () => {
  const updateAssumptions = vi.fn()
  const assumptions = { ...DEFAULT_ASSUMPTIONS, truckCapacityL: 16_000 }
  renderSettings(assumptions, updateAssumptions)

  const capacity = screen.getByRole('spinbutton', { name: 'Truck capacity' })
  const apply = screen.getByRole('button', { name: 'Apply assumptions' })
  fireEvent.change(capacity, { target: { value: '18000' } })
  fireEvent.click(apply)
  expect(updateAssumptions).toHaveBeenLastCalledWith({ ...assumptions, truckCapacityL: 18_000 })

  fireEvent.click(screen.getByRole('button', { name: 'Restore defaults' }))
  fireEvent.click(apply)
  expect(updateAssumptions).toHaveBeenLastCalledWith(DEFAULT_ASSUMPTIONS)
})

it('rejects an invalid truck capacity', () => {
  const updateAssumptions = vi.fn()
  renderSettings(DEFAULT_ASSUMPTIONS, updateAssumptions)
  const capacity = screen.getByRole('spinbutton', { name: 'Truck capacity' })
  fireEvent.change(capacity, { target: { value: '0' } })
  fireEvent.click(screen.getByRole('button', { name: 'Apply assumptions' }))
  expect(updateAssumptions).not.toHaveBeenCalled()
  expect(screen.getByRole('alert')).toHaveTextContent('Enter a value within the range shown for Truck capacity.')
  expect(capacity).toHaveAttribute('aria-invalid', 'true')
  expect(capacity).toHaveFocus()
  expect(screen.getByRole('spinbutton', { name: 'Truck speed' })).not.toHaveAttribute('aria-invalid')
})

it('requires whole minutes for service duration', () => {
  const updateAssumptions = vi.fn()
  renderSettings(DEFAULT_ASSUMPTIONS, updateAssumptions)
  fireEvent.change(screen.getByRole('spinbutton', { name: 'Service duration' }), { target: { value: '2.5' } })
  fireEvent.click(screen.getByRole('button', { name: 'Apply assumptions' }))
  expect(updateAssumptions).not.toHaveBeenCalled()
  expect(screen.getByRole('alert')).toHaveTextContent('Service duration')
  expect(screen.getByText('1–30 min / stop, whole numbers')).toBeVisible()
})
