import { expect, test, type Page } from '@playwright/test'

const nav = (page: Page, name: string) => page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name, exact: true })
// The live clock reads Toronto local time from the dataset's service start date.
const clock = (page: Page, date: string, time: string) => page.getByLabel(`${date}, ${time} Toronto time`)
const BIN = 'LR-06639'

async function disableWebGL(page: Page) {
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
      value: function (this: HTMLCanvasElement, type: string, options?: unknown) {
        return type.startsWith('webgl') || type === 'experimental-webgl' ? null : Reflect.apply(getContext, this, [type, options])
      },
    })
  })
}

test('loads the production dashboard with local assets and working navigation', async ({ page }) => {
  const errors: string[] = []
  const failed: string[] = []
  const external: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
  page.on('requestfailed', (request) => failed.push(request.url()))
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (url.hostname === '127.0.0.1' || url.protocol === 'data:') return route.continue()
    external.push(url.href)
    return route.abort()
  })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Digital Twin' })).toBeVisible()
  await expect(page.getByText('Real Toronto geography · Simulated traffic and waste operations')).toBeVisible()
  await nav(page, 'Overview').click()
  await expect(page.getByRole('heading', { name: 'Operations overview' })).toBeVisible()
  await nav(page, 'Route Optimizer').click()
  await expect(page.getByRole('heading', { name: 'Route Optimizer' })).toBeVisible()
  await nav(page, 'Settings and Methodology').click()
  await expect(page.getByRole('heading', { name: 'Settings and Methodology' })).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('heading', { name: 'Route Optimizer' })).toBeVisible()
  expect(errors).toEqual([])
  expect(failed).toEqual([])
  expect(external).toEqual([])
})

test('keeps selection and filters in the 2D fallback without requesting tiles', async ({ page, baseURL }) => {
  await disableWebGL(page)
  const outsideRequests: string[] = []
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (url.protocol.startsWith('http') && url.origin !== baseURL) outsideRequests.push(url.href)
  })
  await page.goto('/#twin')
  await expect(page.getByRole('heading', { name: 'Digital Twin' })).toBeVisible()
  await expect(page.getByText(/3D is unavailable/)).toBeVisible()
  await page.getByRole('button', { name: '2D Map', exact: true }).click()
  await page.getByRole('button', { name: 'Bin explorer', exact: true }).click()
  await page.getByLabel('Search bins').fill(BIN)
  const bin = page.getByRole('button', { name: `Inspect ${BIN}`, exact: true }).first()
  await expect(bin).toBeVisible()
  await bin.click()
  await expect(page.getByRole('heading', { name: BIN, exact: true })).toBeVisible()
  await page.getByRole('button', { name: '3D City', exact: true }).click()
  await expect(page.getByRole('heading', { name: BIN, exact: true })).toBeVisible()
  await expect(page.getByText(/3D is unavailable/)).toBeVisible()
  await page.getByLabel('Search bins').fill('no-such-bin')
  await expect(bin).toHaveCount(0)
  expect(outsideRequests).toEqual([])
})

test('runs live controls and persists validated preferences', async ({ page }) => {
  await page.goto('/#overview')
  await expect(clock(page, '2026-11-30', '00:00')).toBeVisible()
  await page.getByRole('button', { name: 'Step simulation one hour' }).click()
  await expect(clock(page, '2026-11-30', '01:00')).toBeVisible()
  await page.getByRole('combobox', { name: 'Simulation speed' }).selectOption('4')
  await page.getByRole('button', { name: 'Play simulation' }).click()
  await expect(clock(page, '2026-11-30', '03:00')).toBeVisible({ timeout: 3_000 })
  await page.getByRole('button', { name: 'Pause simulation' }).click()
  await page.getByRole('button', { name: 'Reset simulation' }).click()
  await page.getByRole('button', { name: 'Reset run' }).click()
  await expect(clock(page, '2026-11-30', '00:00')).toBeVisible()
  await page.getByRole('combobox', { name: 'Live scenario' }).selectOption('event')
  await page.getByRole('combobox', { name: 'Live collection policy' }).selectOption('traditional')
  await page.reload()
  await expect(page.getByRole('combobox', { name: 'Simulation speed' })).toHaveValue('4')
  await expect(page.getByRole('combobox', { name: 'Live scenario' })).toHaveValue('event')
  await expect(page.getByRole('combobox', { name: 'Live collection policy' })).toHaveValue('traditional')
  await page.evaluate(() => localStorage.setItem('wastewise.preferences.toronto.v1', '{bad data'))
  await page.reload()
  await expect(page.getByRole('combobox', { name: 'Simulation speed' })).toHaveValue('1')
  await expect(page.getByRole('combobox', { name: 'Live scenario' })).toHaveValue('standard')
})

test('previews a route without advancing simulation and runs a paired experiment', async ({ page }) => {
  await page.goto('/#routes')
  await page.getByRole('button', { name: 'Preview routes' }).click()
  await expect(page.getByText('TRK-01', { exact: true }).first()).toBeVisible()
  await expect(clock(page, '2026-11-30', '00:00')).toBeVisible()
  await nav(page, 'Strategy Comparison').click()
  await page.getByRole('button', { name: 'Run comparison' }).click()
  await expect(page.getByRole('rowheader', { name: 'Estimated tailpipe CO₂' })).toBeVisible({ timeout: 15_000 })
  await page.getByRole('combobox', { name: 'Comparison duration' }).selectOption('3')
  await expect(page.getByRole('heading', { name: 'Comparison results' })).toHaveCount(0)
  await page.getByRole('combobox', { name: 'Comparison scenario' }).selectOption('event')
  await expect(page.getByRole('combobox', { name: 'Event district' })).toHaveValue('downtown')
  await page.getByRole('slider', { name: 'Demand multiplier' }).press('ArrowRight')
  await expect(page.getByRole('slider', { name: 'Demand multiplier' })).toHaveValue('2.9')
  await expect(page.getByRole('button', { name: 'Run comparison' })).toBeEnabled()
  await page.getByRole('button', { name: 'Run comparison' }).click()
  await expect(page.getByRole('rowheader', { name: 'Estimated tailpipe CO₂' })).toBeVisible({ timeout: 15_000 })
  await expect(page.getByText(/Riverside demand event · 3 simulated days/)).toBeVisible()
})

test('works on a narrow viewport with reduced motion', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Digital Twin' })).toBeVisible()
  await page.getByRole('button', { name: 'Open navigation' }).click()
  await nav(page, 'Strategy Comparison').click()
  await expect(page.getByRole('heading', { name: 'Strategy Comparison' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})

test('repeats the demo from the same starting conditions', async ({ page }) => {
  await disableWebGL(page)
  await page.goto('/')
  for (let repeat = 0; repeat < 2; repeat++) {
    await page.getByRole('button', { name: 'Demo mode' }).click()
    await expect(clock(page, '2026-11-30', '00:00')).toBeVisible()
    await page.getByRole('button', { name: 'Open the digital twin' }).click()
    await expect(page.getByRole('heading', { name: 'Digital Twin' })).toBeVisible()
    await page.getByRole('button', { name: 'Announce the Riverside event' }).click()
    await expect(page.getByRole('combobox', { name: 'Live scenario' })).toHaveValue('event')
    await page.getByRole('button', { name: 'Preview adaptive routes' }).click()
    await expect(page.getByRole('heading', { name: 'Route Optimizer' })).toBeVisible()
    await page.getByRole('button', { name: 'Replay a completed shift' }).click()
    await expect(page.getByRole('heading', { name: 'Digital Twin' })).toBeVisible()
    await expect(clock(page, '2026-12-01', '04:00')).toBeVisible()
    const replay = page.getByRole('region', { name: 'Route playback' })
    await expect(replay).toBeVisible()
    await page.getByRole('button', { name: 'Pause replay' }).click()
    await page.getByRole('button', { name: 'Restart replay' }).click()
    await expect(clock(page, '2026-12-01', '04:00')).toBeVisible()
    await page.getByRole('button', { name: 'Compare both strategies' }).click()
    await expect(page.getByRole('rowheader', { name: 'Estimated tailpipe CO₂' })).toBeVisible({ timeout: 15_000 })
    await page.getByRole('button', { name: 'Finish demo' }).click()
  }
})

test('renders the WebGL city and keeps a selected map bin across both views', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/#twin')
  const supportsWebGL = await page.evaluate(() => {
    const context = document.createElement('canvas').getContext('webgl2')
    context?.getExtension('WEBGL_lose_context')?.loseContext()
    return context !== null
  })
  test.skip(!supportsWebGL, 'The test browser lacks WebGL2. The fallback is tested separately.')
  await expect(page.getByRole('region', { name: '3D city view' }).locator('canvas')).toBeVisible({ timeout: 15_000 })
  await page.getByRole('button', { name: '2D Map', exact: true }).click()
  await page.getByRole('button', { name: 'Bin explorer', exact: true }).click()
  await page.getByLabel('Search bins').fill(BIN)
  await page.getByTitle(BIN, { exact: true }).click()
  await expect(page.getByRole('heading', { name: BIN, exact: true })).toBeVisible()
  await page.getByRole('button', { name: '3D City', exact: true }).click()
  await expect(page.getByRole('region', { name: '3D city view' }).locator('canvas')).toBeVisible()
  await expect(page.getByRole('heading', { name: BIN, exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Reset map camera' }).click()
  expect(errors).toEqual([])
})

test('validates and persists edited operating assumptions', async ({ page }) => {
  await page.goto('/#settings')
  const fuelPrice = page.getByRole('spinbutton', { name: 'Fuel price', exact: true })
  await fuelPrice.fill('2.1')
  await page.getByRole('button', { name: 'Apply assumptions' }).click()
  await page.reload()
  await expect(fuelPrice).toHaveValue('2.1')
  await page.getByRole('button', { name: 'Restore defaults' }).click()
  await page.getByRole('button', { name: 'Apply assumptions' }).click()
  await page.reload()
  await expect(fuelPrice).toHaveValue('1.58')
})
