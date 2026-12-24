import { strict as assert } from 'node:assert'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { launch, open } from './chrome.mjs'

const [url, output = 'qa/captures'] = process.argv.slice(2)
if (!url) throw Error('usage: node qa/browser.mjs URL [output_directory]')
await mkdir(output, { recursive: true })

// Observe the real draw calls from the test process without a debug path in the app.
function observe() {
  const gl = WebGL2RenderingContext.prototype
  const upload = gl.bufferData
  const draw = gl.drawArraysInstanced
  const qa = (window.qa = { times: [], count: 0, cancels: 0 })
  // Retain the opaque state handle on startup for read-only sf_value telemetry.
  // All physics, input, and frame calls remain the browser's native Wasm exports.
  for (const method of ['instantiate', 'instantiateStreaming']) {
    const native = WebAssembly[method]
    WebAssembly[method] = async (...args) => {
      const result = await native(...args)
      const instance = result.instance ?? result
      const e = instance.exports
      if (e?.sf_start && e.sf_value) {
        Object.defineProperty(instance, 'exports', {
          value: {
            ...e,
            sf_start(...options) {
              const h = e.sf_start(...options)
              qa.state = () => ({
                speed: e.sf_value(h, 11),
                direct: e.sf_value(h, 12),
                rebounds: e.sf_value(h, 13),
                bank: e.sf_value(h, 14),
                tips: e.sf_value(h, 15),
                returned: e.sf_value(h, 16),
                collected: e.sf_value(h, 17),
                impacts: e.sf_value(h, 20),
              })
              return h
            },
          },
        })
      }
      return result
    }
  }
  document.addEventListener('pointercancel', () => qa.cancels++, true)
  gl.bufferData = function (target, data, ...rest) {
    if (target === this.ARRAY_BUFFER && data instanceof Float32Array) qa.data = data
    return upload.call(this, target, data, ...rest)
  }
  gl.drawArraysInstanced = function (mode, first, vertices, count) {
    qa.count = count
    if (qa.timing) qa.times.push(performance.now())
    return draw.call(this, mode, first, vertices, count)
  }
  qa.handles = () => {
    const grips = []
    for (let i = 0; i < qa.count * 12; i += 12) {
      if (qa.data[i + 5] === 4) grips.push([qa.data[i], qa.data[i + 1]])
    }
    return grips
  }
  qa.signature = () => {
    if (!qa.data) return null
    const buffer = new Uint32Array(qa.data.buffer, qa.data.byteOffset, qa.count * 12)
    let result = 0
    for (const v of buffer) result = (Math.imul(result, 31) + v) | 0
    return result
  }
}

const browser = await launch()
try {
  for (const touch of [false, true]) {
    const name = touch ? 'touch' : 'desktop'
    const [w, h] = touch ? [390, 844] : [1440, 900]
    const { page, errors } = await open(browser, url, w, h, touch, observe)
    page.setDefaultTimeout(6000)
    const cdp = await page.context().newCDPSession(page)
    const shot = async (label) => page.screenshot({ path: join(output, name + '-' + label + '.png') })
    const press = async (selector) => (touch ? page.tap(selector) : page.click(selector))
    const flow = () => page.locator('#flow').inputValue().then(Number)
    const installed = async (selector) => (await page.getAttribute(selector, 'aria-pressed')) === 'true'
    const signature = () => page.evaluate(() => window.qa.signature())
    async function drag(x, y, dx, dy, { steps = 12, cancel = false, duration = 180 } = {}) {
      const box = await page.locator('#machine').boundingBox()
      const point = (fraction) => ({
        x: box.x + (box.width * (x - 34 + dx * fraction)) / 700,
        y: box.y + (box.height * (y + dy * fraction)) / 1024,
      })
      const send = (type, at) =>
        cdp.send('Input.dispatchTouchEvent', {
          type,
          touchPoints: at === undefined ? [] : [point(at)],
        })
      const move = async (i) => {
        const { x, y } = point(i)
        if (touch) await send('touchMove', i)
        else await page.mouse.move(x, y)
      }
      if (touch) await send('touchStart', 0)
      else {
        await move(0)
        await page.mouse.down()
      }
      for (let i = 1; i <= steps; i++) {
        await move(i / steps)
        await page.waitForTimeout(duration / steps)
      }
      if (touch) await send(cancel ? 'touchCancel' : 'touchEnd')
      else await page.mouse.up()
      await page.waitForTimeout(100)
    }
    const handles = () => page.evaluate(() => window.qa.handles())
    async function grip(which) {
      const [x, y] = { flow: [320, 240], pad: [178, 750], bucket: [457, 786], chute: [225, 574] }[which]
      const positions = await handles()
      const distance = ([a, b]) => Math.hypot(a - x, b - y)
      positions.sort((a, b) => distance(a) - distance(b))
      assert.ok(
        positions.length && distance(positions[0]) < 190,
        'no ' + which + ' grip in ' + JSON.stringify(positions),
      )
      return positions[0]
    }
    async function adjust(which, dx, dy, options) {
      const [x, y] = await grip(which)
      await drag(x, y, dx, dy, options)
      const [x2, y2] = await grip(which)
      assert.ok(Math.hypot(x2 - x, y2 - y) > 0.25, which + ' handle did not move from ' + [x, y])
      if (which === 'bucket') assert.ok((x2 - x) * Math.sign(dx) > 10, 'bucket did not follow drag')
      console.log(name, which, [x, y].map(Math.round), 'to', [x2, y2].map(Math.round))
    }
    async function ensureRunning() {
      const before = await signature()
      assert.notEqual(before, null, 'missing GPU batch')
      await page.waitForTimeout(240)
      assert.notEqual(await signature(), before, 'expected machine to be moving')
    }
    try {
      await page.waitForFunction(() => window.qa.count > 0)
      await page.waitForTimeout(500)
      console.log(
        name,
        await page.evaluate(() => {
          const gl = document.querySelector('#machine').getContext('webgl2')
          const ext = gl.getExtension('WEBGL_debug_renderer_info')
          return {
            renderer: ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),
            instances: window.qa.count,
            wasm: performance
              .getEntriesByType('resource')
              .filter((r) => r.name.includes('.wasm'))
              .map((r) => r.decodedBodySize),
          }
        }),
      )
      await shot('opening')
      await ensureRunning()
      const initialFlow = await flow()
      assert.ok(await installed('#splitter'))
      assert.ok(await installed('#pad'))
      const telemetry = async (label) => {
        const state = await page.evaluate(() => window.qa.state?.())
        assert.ok(state, 'Wasm simulation counters unavailable')
        console.log(name, label, state)
        return state
      }
      const before = await telemetry('opening')
      await page.waitForFunction(
        (s) => {
          const a = window.qa.state()
          return a.bank > s.bank && a.direct > s.direct && a.returned > s.returned && a.tips > s.tips
        },
        before,
        { timeout: 10000 },
      )
      await adjust('flow', 85, 0)
      assert.ok((await flow()) > initialFlow, 'hopper drag should increase flow')
      await adjust('pad', 0, 55)
      const spill = await telemetry('pad tilted')
      await page.waitForTimeout(1200)
      await shot('spill')
      await page.waitForFunction(
        (s) => {
          const a = window.qa.state()
          return a.rebounds > s.rebounds && a.collected > s.collected && a.returned > s.returned
        },
        spill,
        { timeout: 8500 },
      )
      await telemetry('after spill')
      await adjust('chute', 0, -60)
      await shot('aim')
      await press('#reset')
      for (const [id, splitter, pad] of [
        ['pad', true, false],
        ['splitter', false, false],
        ['pad', false, true],
        ['splitter', true, true],
      ]) {
        await press('#' + id)
        assert.equal(await installed('#splitter'), splitter)
        assert.equal(await installed('#pad'), pad)
        await ensureRunning()
        await shot('splitter-' + Number(splitter) + '-pad-' + Number(pad))
      }
      await press('#pause')
      await page.waitForTimeout(200)
      const paused = await signature()
      await page.waitForTimeout(160)
      assert.equal(await signature(), paused, 'motion while paused')
      await press('#pause')
      await ensureRunning()
      await page.locator('#flow').focus()
      await page.keyboard.press('End')
      await page.waitForTimeout(150)
      assert.equal(await flow(), 100)
      await page.evaluate(() => (window.qa.timing = true))
      await adjust('bucket', -85, 0, { duration: 1200, steps: 60 })
      await adjust('bucket', 110, 0, { duration: 1200, steps: 60 })
      const times = await page.evaluate(() => {
        window.qa.timing = false
        return window.qa.times
      })
      assert.ok(times.length >= 3, 'not enough draws for timing')
      const intervals = times
        .slice(1)
        .map((t, i) => t - times[i])
        .filter((t) => t > 1)
        .sort((a, b) => a - b)
      console.log(name, 'full-flow bucket drag, ms between WebGL submissions', {
        frames: intervals.length,
        p50: intervals[Math.floor(intervals.length * 0.5)]?.toFixed(1),
        p95: intervals[Math.floor(intervals.length * 0.95)]?.toFixed(1),
      })
      await shot('full')
      await press('#reset')
      await press('#splitter')
      await adjust('flow', -65, 0, { cancel: touch })
      const after = await flow()
      assert.ok(after < initialFlow, 'expected latest drag setting')
      if (touch) assert.ok(await page.evaluate(() => window.qa.cancels > 0), 'no pointercancel event')
      await page.setViewportSize(touch ? { width: h, height: w } : { width: 920, height: 600 })
      await page.waitForTimeout(330)
      assert.equal(await flow(), after)
      assert.equal(await installed('#splitter'), false)
      await ensureRunning()
      if (touch) {
        // In landscape, the host draws its access badge in the bottom right.
        const pad = await page.locator('#pad').boundingBox()
        assert.ok(pad.x + pad.width < h - 190, 'pad overlaps the host badge')
        await press('#pad')
        assert.equal(await installed('#pad'), false)
        await press('#pad')
        assert.equal(await installed('#pad'), true)
      }
      await shot('resized')
      await page.setViewportSize({ width: w, height: h })
      await page.waitForTimeout(280)
      assert.equal(await flow(), after)
      await adjust('flow', 60, 0)
      assert.ok((await flow()) > after, 'drag after resize failed')
      await press('#help')
      await shot('help')
      await press('#instructions button')
      await press('#reset')
      await press('#inspect')
      await page.waitForSelector('#sites i', { state: 'attached' })
      await page.waitForFunction(() => document.querySelector('#actual').textContent === '2,400')
      const counts = () => page.locator('#zones li span').allTextContents()
      const readNumber = (s) => Number(s.replaceAll(',', ''))
      const bins = await counts()
      assert.equal(bins.length, 6)
      assert.equal(bins.map(readNumber).reduce((a, b) => a + b), 2400)
      assert.equal(await page.locator('#phases .active').count(), 1)
      await shot('inspect')
      await press('#probe')
      assert.match(await page.locator('#result').innerText(), /2,399 rejected/)
      await ensureRunning()
      await shot('rejected')
      await press('#result')
      await press('#pause')
      const stopped = await counts()
      await press('#probe')
      await page.waitForTimeout(150)
      assert.deepEqual(await counts(), stopped)
      await press('#details')
      assert.equal(await page.locator('#explain').isVisible(), true)
      assert.equal(await page.locator('#operations tr').count() > 0, true)
      await shot('proofs')
      await press('#explain button')
      await press('#reset')
      assert(await page.isVisible('#probe'))
      await ensureRunning()
      await press('#splitter')
      await page.setViewportSize(touch ? { width: h, height: w } : { width: 1024, height: 700 })
      await page.waitForTimeout(300)
      await shot('inspect-resized')
      assert.equal(await installed('#splitter'), false)
      await press('#probe')
      assert.match(await page.locator('#result').innerText(), /2,399 rejected/)
      await page.keyboard.press('b')
      assert.equal(await page.isVisible('#inspector'), false)
      await ensureRunning()
      assert.deepEqual(errors, [])
      console.log(name, 'passed')
    } catch (err) {
      await shot('failure').catch(() => {})
      console.error(name, err, errors)
      process.exitCode = 1
    } finally {
      await page.context().close()
    }
  }
} finally {
  await browser.close()
}
