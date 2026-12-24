import { launch, open } from './chrome.mjs'
const [url, out = 'screen.png', w = '1440', h = '900', delay = '700', touch = ''] = process.argv.slice(2)
if (!url)
  throw Error(
    'usage: node qa/screenshot.mjs URL [output.png] [width] [height] [delay_milliseconds] [touch]',
  )
const browser = await launch()
try {
  const { page, errors } = await open(browser, url, +w, +h, touch === 'touch')
  await page.waitForTimeout(+delay)
  await page.screenshot({ path: out })
  console.log(
    out,
    await page.title(),
    await page
      .locator('#machine')
      .first()
      .evaluateAll((els) => {
        const canvas = els[0]
        if (!canvas) return 'no #machine'
        const gl = canvas.getContext('webgl2')
        const ext = gl?.getExtension('WEBGL_debug_renderer_info')
        return {
          rect: canvas.getBoundingClientRect().toJSON(),
          pixels: [canvas.width, canvas.height],
          gl: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : !!gl,
        }
      }),
  )
  if (errors.length) process.exitCode = 1
} finally {
  await browser.close()
}
