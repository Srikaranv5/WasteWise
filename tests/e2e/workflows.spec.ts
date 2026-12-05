import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'

const nav = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name, exact: true })
const stepHour = (page: Page) => page.getByRole('button', { name: 'Step simulation one hour' }).click()
// The live clock reads Toronto local time from the dataset's service start date.
const clock = (page: Page, date: string, time: string) => page.getByLabel(`${date}, ${time} Toronto time`)

async function stepHours(page: Page, hours: number) {
  for (let hour = 0; hour < hours; hour++) await stepHour(page)
}

test('inspects an overview alert on the map with filters cleared', async ({ page }) => {
  await page.goto('/#twin')
  await page.getByRole('button', { name: 'Bin explorer', exact: true }).click()
  await page.getByLabel('Search bins').fill('no-such-bin')
  await expect(page.getByText('0 / 94', { exact: true })).toBeVisible()
  await nav(page, 'Overview').click()
  const alert = page.getByRole('region', { name: 'Overview', exact: true })
    .getByRole('button', { name: /^Inspect LR-\d+$/ }).first()
  const binId = (await alert.getAttribute('aria-label'))?.replace('Inspect ', '') ?? ''
  expect(binId).toMatch(/^LR-\d+$/)
  await alert.click()
  await expect(page.getByRole('heading', { name: 'Digital Twin' })).toBeVisible()
  await expect(page.getByRole('heading', { name: binId, exact: true })).toBeVisible()
  await expect(page.getByLabel('Search bins')).toHaveValue('')
  await expect(page.getByText('94 / 94', { exact: true })).toBeVisible()
})

test('filters, searches, and clears the bin explorer', async ({ page }) => {
  await page.goto('/#twin')
  await page.getByRole('button', { name: 'Bin explorer', exact: true }).click()
  await page.getByRole('button', { name: '2D Map', exact: true }).click()
  const count = page.locator('.ww-city-panel-heading span')
  await expect(count).toHaveText('94 / 94')
  await page.getByRole('combobox', { name: 'District' }).selectOption({ label: 'Riverside–Leslieville' })
  await expect(count).toHaveText('94 / 94')
  await page.getByRole('combobox', { name: 'Fill level' }).selectOption('critical')
  const critical = Number((await count.textContent())?.split(' / ')[0])
  expect(critical).toBeLessThan(94)
  for (const label of await page.getByRole('list', { name: 'Matching bins' }).getByRole('button').allTextContents()) {
    expect(Number(label.match(/(\d+)%/)?.[1])).toBeGreaterThanOrEqual(90)
  }
  await page.getByLabel('Search bins').fill('no-such-bin')
  await expect(page.getByText('No bins match these filters.')).toBeVisible()
  await page.getByRole('button', { name: 'Clear filters' }).click()
  await expect(count).toHaveText('94 / 94')
  await page.getByRole('combobox', { name: 'Highlight truck route' }).selectOption('TRK-02')
  await expect(page.getByRole('combobox', { name: 'Highlight truck route' })).toHaveValue('TRK-02')
})

test('walks a route preview into the map and replays a completed shift', async ({ page }) => {
  test.setTimeout(60_000)
  await page.goto('/#routes')
  await expect(page.getByText('No completed shifts yet')).toBeVisible()
  await expect(page.getByText('Ready to preview a route')).toBeVisible()
  await page.getByRole('button', { name: 'Preview routes' }).click()
  await page.getByRole('button', { name: /^TRK-02/ }).click()
  await expect(page.getByRole('heading', { name: 'TRK-02 itinerary' })).toBeVisible()
  const stop = page.getByRole('button', { name: /^Inspect stop LR-\d+$/ }).first()
  const binId = (await stop.getAttribute('aria-label'))?.replace('Inspect stop ', '') ?? ''
  await stop.click()
  await expect(page.getByRole('heading', { name: binId, exact: true })).toBeVisible()
  await expect(page.getByRole('combobox', { name: 'Highlight truck route' })).toHaveValue('TRK-02')

  // The first modeled shift leaves at 20:00. TRK-02 is back by 21:08.
  await stepHours(page, 22)
  await expect(clock(page, '2026-11-30', '22:00')).toBeVisible()
  await nav(page, 'Route Optimizer').click()
  await expect(page.getByRole('heading', { name: 'Dispatched fleet' })).toBeVisible()
  await expect(page.getByText('Recorded dispatch', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: /^Replay route TRK-/ }).first().click()
  await expect(page.getByRole('heading', { name: 'Digital Twin' })).toBeVisible()
  const playback = page.getByRole('region', { name: 'Route playback' })
  await expect(playback).toBeVisible()
  await page.getByRole('button', { name: 'Play simulation' }).click()
  await expect(playback).toHaveCount(0)
  await page.getByRole('button', { name: 'Pause simulation' }).click()
})

test('sends the reserve truck on a daytime response run under the adaptive policy', async ({ page }) => {
  await page.goto('/#twin')
  await expect(page.getByRole('heading', { name: 'Digital Twin' })).toBeVisible()
  // TRK-03 leaves at 10:00 for bins forecast to overflow before the 20:00 shift.
  await stepHours(page, 11)
  await expect(clock(page, '2026-11-30', '11:00')).toBeVisible()
  await nav(page, 'Route Optimizer').click()
  await expect(page.getByRole('heading', { name: 'Response run' })).toBeVisible()
  await expect(page.getByRole('button', { name: /^TRK-03/ })).toBeEnabled()
  await expect(page.getByRole('button', { name: /^TRK-01/ })).toContainText('Not on this run')
})

test('runs live play at the highest speed and pauses cleanly', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/#twin')
  await page.getByRole('combobox', { name: 'Simulation speed' }).selectOption('8')
  await page.getByRole('button', { name: 'Play simulation' }).click()
  await expect(page.getByText('Running', { exact: true })).toBeVisible()
  await expect(clock(page, '2026-11-30', '00:00')).toHaveCount(0, { timeout: 5_000 })
  await page.getByRole('button', { name: 'Pause simulation' }).click()
  await expect(page.getByText('Paused', { exact: true })).toBeVisible()
  const paused = await page.getByRole('timer').getAttribute('aria-label')
  await page.waitForTimeout(1_200)
  await expect(page.getByRole('timer')).toHaveAttribute('aria-label', paused ?? '')
  expect(errors).toEqual([])
})

test('switches the comparison chart metric and downloads a CSV', async ({ page }) => {
  await page.goto('/#comparison')
  await page.getByRole('combobox', { name: 'Comparison duration' }).selectOption('3')
  await page.getByRole('button', { name: 'Run comparison' }).click()
  await expect(page.getByRole('rowheader', { name: 'Estimated tailpipe CO₂' })).toBeVisible({ timeout: 15_000 })
  await page.getByRole('combobox', { name: 'Chart metric' }).selectOption('emissionsKg')
  await expect(page.getByRole('heading', { name: 'Total estimated tailpipe CO₂ (kg)' })).toBeVisible()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download CSV' }).click(),
  ])
  expect(download.suggestedFilename()).toBe('wastewise-comparison-standard-operations-3d-seed71037.csv')
  const path = await download.path()
  const csv = readFileSync(path, 'utf8')
  expect(csv).toContain('WasteWise strategy comparison,Simulated results')
  expect(csv).toContain('Duration (simulated days),3')
  expect(csv).toMatch(/Estimated tailpipe CO₂,kg,[\d.]+,[\d.]+,-?[\d.]+/)
})

test('keeps every comparison value on screen on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/#comparison')
  await page.getByRole('combobox', { name: 'Comparison duration' }).selectOption('1')
  await page.getByRole('button', { name: 'Run comparison' }).click()
  const row = page.getByRole('row', { name: /Estimated tailpipe CO₂/ })
  await expect(row).toBeVisible({ timeout: 15_000 })
  for (const cell of await row.getByRole('cell').all()) {
    const box = await cell.boundingBox()
    expect(box && box.x >= 0 && box.x + box.width <= 390).toBe(true)
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})

test('names invalid settings without changing the live run', async ({ page }) => {
  await page.goto('/')
  await stepHour(page)
  await nav(page, 'Settings and Methodology').click()
  const capacity = page.getByRole('spinbutton', { name: 'Truck capacity', exact: true })
  await capacity.fill('50')
  await page.getByRole('button', { name: 'Apply assumptions' }).click()
  await expect(page.getByRole('alert')).toHaveText('Enter a value within the range shown for Truck capacity.')
  await expect(capacity).toHaveAttribute('aria-invalid', 'true')
  await expect(capacity).toBeFocused()
  await expect(clock(page, '2026-11-30', '01:00')).toBeVisible()
  await capacity.fill('16000')
  await page.getByRole('button', { name: 'Apply assumptions' }).click()
  await expect(clock(page, '2026-11-30', '00:00')).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('keeps saved settings after a full demo and keeps the clock in view', async ({ page }) => {
  await page.goto('/#settings')
  await page.getByRole('spinbutton', { name: 'Fuel price', exact: true }).fill('2.1')
  await page.getByRole('button', { name: 'Apply assumptions' }).click()
  await page.getByRole('combobox', { name: 'Simulation speed' }).selectOption('4')
  await page.getByRole('button', { name: 'Demo mode' }).click()
  const guide = page.getByRole('region', { name: 'Demo guide' })
  await expect(guide.getByText('Step 1 of 6')).toBeVisible()
  const steps = ['Open the digital twin', 'Announce the Riverside event', 'Preview adaptive routes', 'Replay a completed shift']
  for (const [index, label] of steps.entries()) {
    await page.getByRole('button', { name: label }).click()
    await expect(guide.getByText(`Step ${index + 2} of 6`)).toBeVisible()
  }
  await expect(clock(page, '2026-12-01', '04:00')).toBeInViewport()
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
  await page.getByRole('button', { name: 'Compare both strategies' }).click()
  await expect(page.getByRole('rowheader', { name: 'Estimated tailpipe CO₂' })).toBeVisible({ timeout: 15_000 })
  await page.getByRole('button', { name: 'Finish demo' }).click()
  await expect(guide).toHaveCount(0)
  // Finishing keeps the presenter's results on screen.
  await expect(page.getByRole('rowheader', { name: 'Estimated tailpipe CO₂' })).toBeVisible()
  await page.getByRole('combobox', { name: 'Simulation speed' }).selectOption('2')
  await page.reload()
  await expect(page.getByRole('combobox', { name: 'Simulation speed' })).toHaveValue('2')
  await nav(page, 'Settings and Methodology').click()
  await expect(page.getByRole('spinbutton', { name: 'Fuel price', exact: true })).toHaveValue('2.1')
})

test('loads every workspace from the preload cache without further script requests', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
  await page.goto('/#overview')
  await expect(page.getByRole('heading', { name: 'Operations overview' })).toBeVisible()
  await expect(page.locator('[data-workspaces-ready="true"]')).toBeVisible({ timeout: 15_000 })
  const lateScripts: string[] = []
  await page.route('**/*.js', (route) => { lateScripts.push(route.request().url()); return route.abort() })
  for (const [link, heading] of [
    ['Digital Twin', 'Digital Twin'], ['Route Optimizer', 'Route Optimizer'],
    ['Strategy Comparison', 'Strategy Comparison'], ['Settings and Methodology', 'Settings and Methodology'],
    ['Overview', 'Operations overview'],
  ] as const) {
    await nav(page, link).click()
    await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible()
  }
  await nav(page, 'Digital Twin').click()
  await page.getByRole('button', { name: '3D City', exact: true }).click()
  await expect(page.getByText('Loading 3D city…')).toHaveCount(0, { timeout: 5_000 })
  expect(lateScripts).toEqual([])
  expect(errors).toEqual([])
})
