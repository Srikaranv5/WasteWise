import { expect, test } from '@playwright/test'

test('supports keyboard navigation and browser history on desktop', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/#routes')

  const main = page.getByRole('main')
  const navigation = page.getByRole('navigation', { name: 'Main navigation' })
  const routes = navigation.getByRole('link', { name: 'Route Optimizer', exact: true })
  const comparison = navigation.getByRole('link', { name: 'Strategy Comparison', exact: true })
  const skip = page.getByRole('link', { name: 'Skip to content' })

  await expect(main.getByRole('heading', { name: 'Route Optimizer', exact: true })).toBeVisible()
  await expect(routes).toHaveAttribute('aria-current', 'page')
  await page.keyboard.press('Tab')
  await expect(skip).toBeFocused()
  await expect(skip).toBeInViewport()
  await page.keyboard.press('Enter')
  await expect(main).toBeFocused()
  await expect(page).toHaveURL(/#routes$/)

  await comparison.press('Enter')
  await expect(main.getByRole('heading', { name: 'Strategy Comparison', exact: true })).toBeVisible()
  await expect(comparison).toHaveAttribute('aria-current', 'page')
  await expect(routes).not.toHaveAttribute('aria-current', 'page')
  await expect(page).toHaveURL(/#comparison$/)

  await page.goBack()
  await expect(main.getByRole('heading', { name: 'Route Optimizer', exact: true })).toBeVisible()
  await expect(routes).toHaveAttribute('aria-current', 'page')
  await page.goForward()
  await expect(main.getByRole('heading', { name: 'Strategy Comparison', exact: true })).toBeVisible()
  await expect(comparison).toHaveAttribute('aria-current', 'page')
})

test('derives the overview from the Toronto pilot and virtual clock', async ({ page }) => {
  await page.goto('/#overview')

  const overview = page.getByRole('region', { name: 'Overview', exact: true })
  const targets = overview.getByRole('article').filter({ hasText: 'Modeled targets' })
  const districts = overview.getByRole('progressbar', { name: /average fill$/ })

  await expect(overview.getByRole('heading', { name: 'Operations overview' })).toBeVisible()
  await expect(overview.getByText('Toronto Pilot · Riverside–Leslieville', { exact: true })).toBeVisible()
  await overview.getByText('More operating measures').click()
  await expect(targets.getByText('94', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Expand sidebar' }).click()
  await expect(page.getByText('Simulated data', { exact: true })).toBeVisible()
  await expect(page.getByLabel('2026-11-30, 00:00 Toronto time')).toBeVisible()
  await expect(districts).toHaveCount(1)
  const districtFill = () => districts.evaluateAll((bars) => bars.map((bar) => (bar as HTMLProgressElement).value))
  const initialFill = await districtFill()

  await page.getByRole('button', { name: 'Step simulation one hour' }).click()
  await expect(page.getByLabel('2026-11-30, 01:00 Toronto time')).toBeVisible()
  await expect.poll(districtFill).not.toEqual(initialFill)
  await expect(overview.getByText(/L generated across the city/)).toBeVisible()
})

for (const width of [320, 390]) {
  test(`keeps keyboard focus in the mobile navigation at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/')

    const menu = page.getByRole('button', { name: 'Open navigation', exact: true })
    const drawer = page.getByRole('dialog', { name: 'Workspace navigation' })
    const main = page.getByRole('main')
    await expect(drawer).toBeHidden()
    await expect(menu).toHaveAttribute('aria-expanded', 'false')
    await page.keyboard.press('Tab')
    await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(menu).toBeFocused()
    await page.keyboard.press('Enter')

    const city = drawer.getByRole('link', { name: 'Digital Twin', exact: true })
    await expect(drawer).toBeVisible()
    await expect(drawer).toHaveAttribute('aria-modal', 'true')
    await expect(city).toBeFocused()
    const backgroundControl = page.getByRole('button', { name: 'Play simulation', includeHidden: true })
    await backgroundControl.evaluate((element: HTMLElement) => element.focus())
    await expect(city).toBeFocused()
    const demo = drawer.getByRole('button', { name: /Demo mode/ })
    await demo.focus()
    await page.keyboard.press('Tab')
    await expect(drawer.getByRole('link', { name: /WasteWise/ })).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    await expect(demo).toBeFocused()
    await page.keyboard.press('Escape')

    await expect(drawer).toBeHidden()
    await expect(menu).toBeFocused()
    await page.keyboard.press('Enter')
    const settings = drawer.getByRole('link', { name: 'Settings and Methodology', exact: true })
    await settings.press('Enter')

    await expect(drawer).toBeHidden()
    await expect(main).toBeFocused()
    await expect(main.getByRole('heading', { name: 'Settings and Methodology', exact: true })).toBeVisible()
    await expect(page).toHaveURL(/#settings$/)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  })
}

test('keeps the full mobile drawer reachable on a short landscape viewport', async ({ page }) => {
  await page.setViewportSize({ width: 667, height: 320 })
  await page.goto('/')

  const menu = page.getByRole('button', { name: 'Open navigation', exact: true })
  const drawer = page.getByRole('dialog', { name: 'Workspace navigation' })
  await menu.click()
  const demo = drawer.getByRole('button', { name: /Demo mode/ })
  await demo.focus()
  await expect(demo).toBeInViewport({ ratio: 1 })
  await drawer.getByRole('button', { name: 'Close navigation', exact: true }).click()
  await expect(drawer).toBeHidden()
  await expect(menu).toBeFocused()
})
