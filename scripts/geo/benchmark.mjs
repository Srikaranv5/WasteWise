/* global requestAnimationFrame, window, WebGL2RenderingContext */
import { Buffer } from 'node:buffer'
import { log } from 'node:console'
import { readFile } from 'node:fs/promises'
import { arch, cpus, platform } from 'node:os'
import { performance } from 'node:perf_hooks'
import process from 'node:process'
import { chromium } from '@playwright/test'
import { createServer, preview } from 'vite'

function measure(run) {
  const start = performance.now()
  const result = run()
  return { result, milliseconds: performance.now() - start }
}

function rounded(value) { return Math.round(value * 10) / 10 }

async function engineTimings() {
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' })
  try {
    const engine = await server.ssrLoadModule('/src/engine/index.ts')
    const { DEFAULT_SCENARIO, TORONTO_DEMAND, TORONTO_DISPATCH_MINUTE } = await server.ssrLoadModule('/src/domain/config.ts')
    const { validateGeographicCity } = await server.ssrLoadModule('/src/engine/world/datasets.ts')
    const { roadGraph } = await server.ssrLoadModule('/src/engine/routing/roads.ts')
    const text = await readFile('src/data/toronto.json', 'utf8')
    const dataset = measure(() => validateGeographicCity(JSON.parse(text)))
    const city = dataset.result
    const graph = measure(() => roadGraph({ ...city }))
    const firstPath = measure(() => graph.result.path(city.depotNodeId, city.bins[0].nodeId))
    const config = { ...DEFAULT_SCENARIO, dispatchMinuteOfDay: TORONTO_DISPATCH_MINUTE, demandAssumptions: TORONTO_DEMAND }
    const run = measure(() => {
      const tape = engine.createDemandTape(city, config)
      return engine.runComparison(city, config, tape)
    })
    const repeat = Array.from({ length: 7 }, () => measure(() => engine.runComparison(city, config, engine.createDemandTape(city, config))).milliseconds)
      .sort((a, b) => a - b)
    const preview = measure(() => {
      const live = engine.createRun(city, config, 'adaptive')
      return engine.planRoutes(city, live.snapshot, engine.forecastBins(live.snapshot, city, config), config, 'adaptive')
    })
    const { traditional, adaptive } = run.result
    return { localDatasetBytes: Buffer.byteLength(text), jsonDecodeValidateAndGraphMs: rounded(dataset.milliseconds),
      separateGraphSetupMs: rounded(graph.milliseconds), firstDirectedPathMs: rounded(firstPath.milliseconds),
      coldSevenDayPairIncludingDemandMs: rounded(run.milliseconds), warmSevenDayMedianMs: rounded(repeat[3]),
      warmRangeMs: [rounded(repeat[0]), rounded(repeat.at(-1))], warmPlanIncludingForecastMs: rounded(preview.milliseconds),
      results: { traditional, adaptive }, nodeHeapMegabytes: rounded(process.memoryUsage().heapUsed / 1_000_000) }
  } finally {
    await server.close()
  }
}

async function sampleRender(page, canvas) {
  await canvas.scrollIntoViewIfNeeded()
  const area = await canvas.boundingBox()
  const x = area.x + area.width * .40
  const y = area.y + area.height * .42
  const sample = page.evaluate(() => new Promise((resolve) => {
    const start = performance.now()
    window.wastewiseBenchmarkDraws = []
    function paint(now) {
      if (now - start < 2_500) {
        requestAnimationFrame(paint)
        return
      }
      const draws = window.wastewiseBenchmarkDraws
      const slowFrames = draws.filter((draw, index) => index > 0 && draw - draws[index - 1] > 34).length
      resolve({ framesPerSecond: draws.length * 1_000 / (now - start), slowFrames })
    }
    requestAnimationFrame(paint)
  }))
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 65, y + 28, { steps: 25 })
  await page.mouse.move(x - 30, y + 13, { steps: 25 })
  await page.mouse.up()
  const result = await sample
  return { framesPerSecond: rounded(result.framesPerSecond), slowFrames: result.slowFrames }
}

async function browserTimings() {
  const server = await preview({ preview: { host: '127.0.0.1', port: 4194, strictPort: true } })
  const hardware = process.argv.includes('--hardware')
  const browser = await chromium.launch({
    ...(hardware && { channel: 'chromium', ignoreDefaultArgs: ['--use-angle=swiftshader'] }),
    args: ['--enable-precise-memory-info', ...(hardware ? ['--enable-gpu', '--use-angle=metal'] : [])],
  })
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
    await page.addInitScript(() => {
      const clear = WebGL2RenderingContext.prototype.clear
      WebGL2RenderingContext.prototype.clear = function (mask) {
        const draws = window.wastewiseBenchmarkDraws
        if (draws && mask & this.COLOR_BUFFER_BIT) {
          const now = performance.now()
          if (!draws.length || now - draws.at(-1) > 4) draws.push(now)
        }
        return Reflect.apply(clear, this, [mask])
      }
    })
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    const start = performance.now()
    await page.goto('http://127.0.0.1:4194/?city=toronto')
    await page.getByText('Real-world geography · Simulated waste operations').waitFor()
    const firstReadyMs = rounded(performance.now() - start)
    await page.getByRole('link', { name: 'Digital Twin' }).click()
    const view = page.getByLabel('3D city canvas')
    const canvas = view.locator('canvas')
    await canvas.waitFor({ timeout: 15_000 })
    await page.getByRole('button', { name: /Inspect LR-/ }).first().click()
    if (process.env.WASTEWISE_BENCH_SCREENSHOTS) {
      await page.screenshot({ path: process.env.WASTEWISE_BENCH_SCREENSHOTS + '/toronto-3d.png' })
    }
    await page.getByRole('button', { name: 'Play simulation', exact: true }).click()
    const normal = await sampleRender(page, canvas)
    await page.getByText('Map layers and display').click()
    await page.getByRole('checkbox', { name: 'Low graphics quality' }).check()
    const low = await sampleRender(page, canvas)
    await page.getByRole('button', { name: 'Pause simulation', exact: true }).click()
    const webgl = await canvas.evaluate((element) => {
      const gl = element.getContext('webgl2')
      const info = gl?.getExtension('WEBGL_debug_renderer_info')
      return { renderer: info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl?.getParameter(gl.RENDERER),
        usedHeapMegabytes: performance.memory?.usedJSHeapSize / 1_000_000 }
    })
    await page.getByRole('button', { name: '2D Map', exact: true }).click()
    if (process.env.WASTEWISE_BENCH_SCREENSHOTS) {
      await page.screenshot({ path: process.env.WASTEWISE_BENCH_SCREENSHOTS + '/toronto-2d.png' })
    }
    await page.getByRole('link', { name: 'Strategy Comparison' }).click()
    const runStart = performance.now()
    await page.getByRole('button', { name: 'Run comparison' }).click()
    await page.getByRole('rowheader', { name: 'Missed service requirements' }).waitFor()
    return { firstReadyMs, userVisibleComparisonMs: rounded(performance.now() - runStart), normal, low, ...webgl, errors }
  } finally {
    await browser.close()
    await server.close()
  }
}

const output = { node: process.version, os: `${platform()} ${arch()}`, processor: cpus()[0]?.model,
  engine: await engineTimings() }
if (process.argv.includes('--browser')) output.browser = await browserTimings()
log(JSON.stringify(output, null, 2))
