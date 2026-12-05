import { expect, test } from '@playwright/test'

const environment = 'City environment'

async function guardOffline(page: import('@playwright/test').Page, baseURL: string) {
  const offOrigin: string[] = []
  await page.route('**/*', (route) => {
    if (new URL(route.request().url()).origin === new URL(baseURL).origin) return route.continue()
    offOrigin.push(route.request().url())
    return route.abort()
  })
  return offOrigin
}

test('runs the Toronto presentation offline through real maps, replay and paired comparison', async ({ page, baseURL }) => {
  test.setTimeout(75_000)
  const offOrigin = await guardOffline(page, baseURL!)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/?city=toronto')
  await expect(page.getByText('Real-world geography · Simulated waste operations')).toBeVisible()
  await expect(page.getByRole('combobox', { name: environment })).toHaveValue('toronto')
  await page.getByRole('button', { name: /Demo mode/ }).click()
  const guide = page.getByRole('region', { name: 'Demo guide' })
  await expect(guide.getByText('Step 1 of 6')).toBeVisible()
  await guide.getByRole('button', { name: 'Open the digital twin' }).click()
  const canvas = page.getByLabel('3D city canvas')
  await expect(canvas).toBeVisible({ timeout: 15_000 })
  const detail = page.getByRole('region', { name: 'Bin details' })
  const id = await detail.getByRole('heading', { level: 2 }).innerText()
  await expect(detail.getByText('Documented receptacle location')).toBeVisible()
  await expect(detail.getByText('Simulated fill')).toBeVisible()
  await expect(page.getByRole('region', { name: '3D city view' }).getByRole('link', { name: /Open Government Licence/ })).toBeVisible()
  await page.getByText('Map layers and display').click()
  await page.getByRole('checkbox', { name: 'Top-down camera' }).check()
  await page.getByRole('button', { name: '2D Map', exact: true }).click()
  await expect(page.getByRole('region', { name: '2D city map' }).getByRole('link', { name: /Open Government Licence/ })).toBeVisible()
  await expect(page.locator(`.leaflet-marker-icon[title="${id}"]`)).toBeVisible()
  await expect(detail.getByRole('heading', { name: id })).toBeVisible()
  await page.getByRole('checkbox', { name: 'Collection frequency', exact: true }).check()
  await page.getByRole('checkbox', { name: 'Residential areas (context)', exact: true }).check()
  await expect(page.getByLabel('Collection frequency legend')).toBeVisible()
  await guide.getByRole('button', { name: 'Announce the Riverside event' }).click()
  await guide.getByRole('button', { name: 'Preview adaptive routes' }).click()
  await expect(page.getByRole('heading', { name: 'Planned fleet' })).toBeVisible()
  await guide.getByRole('button', { name: 'Replay a completed shift' }).click()
  await expect(page.getByRole('region', { name: 'Route playback' })).toBeVisible()
  await guide.getByRole('button', { name: 'Compare both strategies' }).click()
  await expect(page.getByRole('rowheader', { name: 'Missed service requirements' })).toBeVisible({ timeout: 15_000 })
  await expect(page.getByRole('rowheader', { name: 'Urgent bins unassigned at dispatch' })).toBeVisible()
  await guide.getByRole('button', { name: 'Finish demo' }).click()
  await expect(guide).toHaveCount(0)
  await page.getByRole('link', { name: 'Settings and Methodology' }).click()
  await expect(page.getByRole('region', { name: 'Dataset transparency' }).getByText(/94 municipal records/)).toBeVisible()
  await page.getByText('Published residential dates (context)').click()
  await expect(page.getByRole('table').getByRole('columnheader', { name: 'Toronto date' })).toBeVisible()
  expect(offOrigin).toEqual([])
  expect(errors).toEqual([])
})

test('switches city state and preferences and restores Toronto in the 2D WebGL fallback', async ({ page }) => {
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
      configurable: true,
      value: function (this: HTMLCanvasElement, type: string, options?: unknown) {
        if (type.includes('webgl')) return null
        return Reflect.apply(getContext, this, [type, options])
      },
    })
  })
  await page.goto('/#twin')
  const selector = page.getByRole('combobox', { name: environment })
  await page.getByRole('button', { name: 'Inspect BIN-001' }).click()
  await page.getByRole('combobox', { name: 'Simulation speed' }).selectOption('4')
  await selector.selectOption('toronto')
  await expect(page.getByText('Real-world geography · Simulated waste operations')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Bin details' })).toHaveCount(0)
  await expect(page.getByText('3D is unavailable on this device. Showing the same city in 2D.')).toBeVisible()
  await expect(page.getByRole('combobox', { name: 'Simulation speed' })).toHaveValue('1')
  const bin = page.getByRole('button', { name: /Inspect LR-/ }).first()
  await bin.click()
  await expect(page.getByText('Documented receptacle location')).toBeVisible()
  await page.getByText('Provenance and service filters').click()
  await page.getByRole('combobox', { name: 'Location provenance' }).selectOption('estimated')
  await expect(page.getByText('No bins match these filters.')).toBeVisible()
  await page.getByRole('button', { name: 'Clear filters' }).click()
  await expect(bin).toBeVisible()
  await page.getByRole('combobox', { name: 'Simulation speed' }).selectOption('2')
  await page.reload()
  await expect(page.getByRole('combobox', { name: environment })).toHaveValue('toronto')
  await expect(page.getByRole('combobox', { name: 'Simulation speed' })).toHaveValue('2')
  await selector.selectOption('harbor')
  await expect(page.getByRole('button', { name: 'Inspect BIN-001' })).toBeVisible()
  await expect(page.getByRole('combobox', { name: 'Simulation speed' })).toHaveValue('4')
})

test('reports a corrupt local Toronto dataset and keeps Harbor City available', async ({ page }) => {
  await page.route('**/toronto-*.json', (route) => route.fulfill({ json: { invalid: true } }))
  await page.goto('/?city=toronto')
  await expect(page.getByRole('alert')).toContainText('Toronto could not load')
  await page.getByRole('button', { name: 'Use Harbor City' }).click()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.getByRole('combobox', { name: environment })).toHaveValue('harbor')
  await expect(page.getByRole('heading', { name: 'Operations overview' })).toBeVisible()
})
