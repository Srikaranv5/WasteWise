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

function rounded(value) {
  return Math.round(value * 10) / 10
}

async function engineTimings() {
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' })
  try {
    const engine = await server.ssrLoadModule('/src/engine/index.ts')
    const { DEFAULT_SCENARIO, TORONTO_DEMAND, TORONTO_DISPATCH_MINUTE } =
      await server.ssrLoadModule('/src/domain/config.ts')
    const { validateGeographicCity } = await server.ssrLoadModule('/src/engine/world/datasets.ts')
    const { roadGraph } = await server.ssrLoadModule('/src/engine/routing/roads.ts')
    const text = await readFile('src/data/toronto.json', 'utf8')
    const dataset = measure(() => validateGeographicCity(JSON.parse(text)))
    const city = dataset.result
    const graph = measure(() => roadGraph({ ...city }))
    const firstPath = measure(() => graph.result.path(city.depotNodeId, city.bins[0].nodeId))
    const config = {
      ...DEFAULT_SCENARIO,
      dispatchMinuteOfDay: TORONTO_DISPATCH_MINUTE,
      demandAssumptions: TORONTO_DEMAND,
    }
    const run = measure(() => {
      const tape = engine.createDemandTape(city, config)
      return engine.runComparison(city, config, tape)
    })
    const repeat = Array.from(
      { length: 7 },
      () => measure(() => engine.runComparison(city, config, engine.createDemandTape(city, config))).milliseconds,
    ).sort((a, b) => a - b)
    const preview = measure(() => {
      const live = engine.createRun(city, config, 'adaptive')
      return engine.planRoutes(
        city,
        live.snapshot,
        engine.forecastBins(live.snapshot, city, config),
        config,
        'adaptive',
      )
    })
    const { traditional, adaptive } = run.result
    return {
      localDatasetBytes: Buffer.byteLength(text),
      jsonDecodeValidateAndGraphMs: rounded(dataset.milliseconds),
      separateGraphSetupMs: rounded(graph.milliseconds),
      firstDirectedPathMs: rounded(firstPath.milliseconds),
      coldSevenDayPairIncludingDemandMs: rounded(run.milliseconds),
      warmSevenDayMedianMs: rounded(repeat[3]),
      warmRangeMs: [rounded(repeat[0]), rounded(repeat.at(-1))],
      warmPlanIncludingForecastMs: rounded(preview.milliseconds),
      results: { traditional, adaptive },
      nodeHeapMegabytes: rounded(process.memoryUsage().heapUsed / 1_000_000),
    }
  } finally {
    await server.close()
  }
}

async function sampleRender(page, canvas, orbit) {
  // Give the canvas the entire 1080p viewport without counting the surrounding dashboard.
  const full = await page.addStyleTag({
    content:
      '.ww-city .ww-city-map-stage { position:fixed!important; inset:0!important; z-index:9999!important; width:100vw!important; height:100vh!important; }',
  })
  try {
    await page.waitForTimeout(2300)
    const sample = page.evaluate(
      () =>
        new Promise((resolve) => {
          window.wastewiseBenchmarkDraws = []
          window.wastewiseCompletedFrames = 0
          const start = performance.now()
          function poll(now) {
            if (now - start < 8000) return requestAnimationFrame(poll)
            const frames = window.wastewiseBenchmarkDraws
            const intervals = frames
              .slice(1)
              .map((time, i) => time - frames[i])
              .sort((a, b) => a - b)
            resolve({
              completed: window.wastewiseCompletedFrames,
              frames: frames.length,
              seconds: (now - start) / 1000,
              fps: (window.wastewiseCompletedFrames * 1000) / (now - start),
              p95FrameMs: intervals[Math.floor(intervals.length * 0.95)],
            })
          }
          requestAnimationFrame(poll)
        }),
    )
    if (orbit) {
      await page.mouse.move(890, 590)
      await page.mouse.down()
      await page.mouse.move(1040, 620, { steps: 100 })
      await page.mouse.move(935, 605, { steps: 100 })
      await page.mouse.up()
    }
    const result = await sample
    const viewport = await canvas.evaluate((el) => ({
      width: el.clientWidth,
      height: el.clientHeight,
      buffer: [el.width, el.height],
    }))
    const active = await page
      .locator('.ww-living-hud')
      .evaluate((el) => ({
        quality: el.dataset.quality, cars: Number(el.dataset.cars),
        drawCalls: Number(el.dataset.calls), triangles: Number(el.dataset.triangles),
        geometries: Number(el.dataset.geometries), textures: Number(el.dataset.textures),
      }))
    return {
      ...viewport,
      ...active,
      submittedFrames: result.frames,
      completedFrames: result.completed,
      seconds: rounded(result.seconds),
      fps: rounded(result.fps),
      p95FrameMs: rounded(result.p95FrameMs),
    }
  } finally {
    await full.evaluate((el) => el.remove())
  }
}

async function browserTimings() {
  const server = await preview({ preview: { host: '127.0.0.1', port: 0 } })
  const port = server.httpServer.address().port
  const hardware = process.argv.includes('--hardware') || process.argv.includes('--require-rtx4070')
  const args = hardware
    ? [
        '--enable-gpu',
        '--force-device-scale-factor=1',
        ...(platform() === 'darwin' ? ['--use-angle=metal'] : platform() === 'win32' ? ['--use-angle=d3d11'] : []),
      ]
    : []
  let browser
  try {
    browser = await chromium.launch({
      ...(hardware && { channel: 'chromium', headless: false, ignoreDefaultArgs: ['--use-angle=swiftshader'] }),
      args,
    })
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 })
    await page.addInitScript(() => {
      const raf = window.requestAnimationFrame.bind(window)
      let timestamp = 0
      let renderer,
        submitted = false,
        lastSample
      const fences = []
      window.requestAnimationFrame = (callback) =>
        raf((t) => {
          timestamp = t
          callback(t)
          const sample = window.wastewiseBenchmarkDraws
          if (!renderer || !sample) return
          if (lastSample !== sample) {
            for (const fence of fences) renderer.deleteSync(fence)
            fences.length = 0
            lastSample = sample
          }
          while (fences.length) {
            const status = renderer.clientWaitSync(fences[0], 0, 0)
            if (status !== renderer.ALREADY_SIGNALED && status !== renderer.CONDITION_SATISFIED) break
            renderer.deleteSync(fences.shift())
            window.wastewiseCompletedFrames++
          }
          if (submitted) {
            const fence = renderer.fenceSync(renderer.SYNC_GPU_COMMANDS_COMPLETE, 0)
            if (fence) fences.push(fence)
            renderer.flush()
            submitted = false
          }
        })
      const clear = WebGL2RenderingContext.prototype.clear
      WebGL2RenderingContext.prototype.clear = function (mask) {
        const samples = window.wastewiseBenchmarkDraws
        if (samples && mask & this.COLOR_BUFFER_BIT && timestamp > 0 && samples.at(-1) !== timestamp) {
          samples.push(timestamp)
          const context = this.canvas.getContext('webgl2')
          if (renderer !== context) {
            for (const fence of fences) renderer?.deleteSync(fence)
            fences.length = 0
            renderer = context
          }
          submitted = true
        }
        return Reflect.apply(clear, this, [mask])
      }
    })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    const loading = performance.now()
    await page.goto('http://127.0.0.1:' + port + '/#twin')
    const canvas = page.getByLabel('3D city canvas').locator('canvas')
    await canvas.waitFor()
    const sceneReadyMs = rounded(performance.now() - loading)
    const renderer = await canvas.evaluate((el) => {
      const gl = el.getContext('webgl2'),
        info = gl.getExtension('WEBGL_debug_renderer_info')
      return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
    })
    if (process.argv.includes('--require-rtx4070') && !/NVIDIA.*RTX\s*4070.*Laptop/i.test(renderer)) {
      throw new Error('RTX 4070 Laptop verification failed. Browser reports ' + renderer)
    }
    const samples = []
    for (const preset of ['Performance', 'Balanced', 'Ultra']) {
      await page.getByLabel('Graphics preset').selectOption(preset)
      await page.getByRole('button', { name: 'Living Toronto tour' }).click()
      await page.getByRole('button', { name: 'Reset map camera' }).click()
      samples.push({ preset, scene: 'overview orbit', ...(await sampleRender(page, canvas, true)) })
      await page.getByLabel('City camera', { exact: true }).selectOption('street')
      samples.push({ preset, scene: 'street', ...(await sampleRender(page, canvas, false)) })
    }
    await page.getByText('Map layers and display').click()
    await page.getByLabel('Traffic density').press('End')
    samples.push({
      preset: 'Ultra',
      scene: 'street at maximum density',
      ...(await sampleRender(page, canvas, false)),
    })
    const guide = page.getByRole('region', { name: 'Demo guide' })
    for (const label of [
      'Inspect a street bin',
      'Plan the collection',
      'Follow a scheduled truck',
      'Watch collection',
    ])
      await guide.getByRole('button', { name: label }).click()
    await page.getByLabel('Graphics preset').selectOption('Ultra')
    samples.push({ preset: 'Ultra', scene: 'recorded truck follow', ...(await sampleRender(page, canvas, false)) })
    return { renderer, sceneReadyMs, headed: hardware, browserVersion: browser.version(), samples, errors }
  } finally {
    await browser?.close()
    await server.close()
  }
}

const output = {
  node: process.version,
  os: `${platform()} ${arch()}`,
  processor: cpus()[0]?.model,
  engine: await engineTimings(),
}
if (process.argv.includes('--browser')) output.browser = await browserTimings()
log(JSON.stringify(output, null, 2))
