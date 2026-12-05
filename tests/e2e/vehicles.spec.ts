import { expect, test, type Locator, type Page } from '@playwright/test'

async function openCompletedReplay(page: Page) {
  await page.goto('/#twin')
  await expect(page.getByRole('heading', { name: 'Digital Twin' })).toBeVisible()
  const step = page.getByRole('button', { name: 'Step simulation one hour' })
  // The first modeled shift leaves at 20:00 and TRK-01 returns at 01:30 the next day.
  for (let hour = 0; hour < 26; hour++) await step.click()
  await expect(page.getByLabel('2026-12-01, 02:00 Toronto time')).toBeVisible()
  await page.getByRole('button', { name: 'Replay route for TRK-01' }).click()
  const playback = page.getByRole('region', { name: 'Route playback' })
  await expect(playback).toBeVisible()
  await playback.getByRole('button', { name: 'Pause replay' }).click()
  return playback.getByRole('slider', { name: 'Replay position' })
}

async function scrubTo(slider: Locator, fraction: number) {
  await slider.evaluate((input: HTMLInputElement, share) => {
    const min = Number(input.min)
    const max = Number(input.max)
    const value = String(Math.round((min + (max - min) * share) * 2) / 2)
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    setter?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  }, fraction)
}

test('moves the 2D replay truck when the paused replay is scrubbed', async ({ page }) => {
  await page.goto('/#twin')
  await page.getByRole('button', { name: '2D Map', exact: true }).click()
  const slider = await openCompletedReplay(page)
  const truck = page.getByTitle('TRK-01', { exact: true })
  await scrubTo(slider, 0.25)
  const quarter = await truck.boundingBox()
  await scrubTo(slider, 0.6)
  await expect.poll(async () => {
    const box = await truck.boundingBox()
    return box && quarter ? Math.hypot(box.x - quarter.x, box.y - quarter.y) : 0
  }).toBeGreaterThan(4)
  await scrubTo(slider, 1)
  await page.getByRole('button', { name: 'Return to live' }).click()
  await expect(page.getByRole('region', { name: 'Route playback' })).toHaveCount(0)
})

test('redraws the 3D replay truck when the paused replay is scrubbed', async ({ page }) => {
  // This test renders 26 hourly steps and reads canvas pixels through software WebGL.
  test.setTimeout(60_000)
  await page.goto('/#twin')
  const supportsWebGL = await page.evaluate(() => {
    const context = document.createElement('canvas').getContext('webgl2')
    context?.getExtension('WEBGL_lose_context')?.loseContext()
    return context !== null
  })
  test.skip(!supportsWebGL, 'The test browser lacks WebGL2.')
  await page.getByRole('button', { name: '3D City', exact: true }).click()
  const canvas = page.getByRole('region', { name: '3D city view' }).locator('canvas')
  await expect(canvas).toBeVisible({ timeout: 15_000 })
  // Every fleet truck has a screen-sized marker at the default overview zoom.
  for (const id of ['TRK-01', 'TRK-02', 'TRK-03']) await expect(page.locator(`[data-truck="${id}"]`)).toBeVisible()
  const slider = await openCompletedReplay(page)
  await scrubTo(slider, 0.25)
  await page.waitForTimeout(600)
  const quarter = await canvas.screenshot()
  await page.waitForTimeout(300)
  // A paused, unscrubbed scene stays still, so any later difference comes from the truck.
  expect((await canvas.screenshot()).equals(quarter)).toBe(true)
  await scrubTo(slider, 0.6)
  await expect.poll(async () => (await canvas.screenshot()).equals(quarter), { timeout: 5_000 }).toBe(false)
  await expect(page.locator('[data-truck="TRK-01"]')).toContainText('TRK-01')
})
