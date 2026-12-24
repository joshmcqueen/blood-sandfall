import { chromium } from 'playwright-core'

export async function launch() {
  return chromium.launch({ channel: 'chrome', headless: true })
}

export async function open(browser, url, width, height, touch = false, setup) {
  const page = await browser.newPage({
    viewport: { width, height },
    isMobile: touch,
    hasTouch: touch,
    deviceScaleFactor: touch ? 2 : 1,
  })
  const errors = []
  page.on('console', (msg) => {
    if (['error', 'warning'].includes(msg.type())) console.warn(msg.type(), msg.text())
    if (msg.type() === 'error') errors.push(msg.text())
  })
  page.on('pageerror', (error) => {
    console.error(error)
    errors.push(error.message)
  })
  page.on('requestfailed', (r) => {
    if (r.failure()?.errorText !== 'net::ERR_ABORTED')
      errors.push(r.url() + ' ' + r.failure()?.errorText)
  })
  if (setup) await page.addInitScript(setup)
  await page.goto(url, { waitUntil: 'load' })
  return { page, errors }
}
