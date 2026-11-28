import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import lzString from 'lz-string'
import puppeteer from 'puppeteer-core'
import sample from '../fixtures/spviewer-decoded.json' with { type: 'json' }
import { ackType, offerType } from '../src/contract.js'

const extensionPath = fileURLToPath(new URL('../dist/chrome', import.meta.url))
const screenshotDirectory = new URL('../dist/screenshots/', import.meta.url)
const sourceUrl = 'https://www.spviewer.eu/performance'
const destinationUrl = 'https://foundryline.anvilgrove.de/projects'
const unexpectedUrl = 'https://example.com/'
const executablePath = process.env.CHROME_FOR_TESTING
if (!executablePath) throw new Error('Set CHROME_FOR_TESTING to the Chrome for Testing executable.')

const profile = await mkdtemp(join(tmpdir(), 'foundryline-chrome-'))
await mkdir(screenshotDirectory, { recursive: true })
let browser

async function launch() {
  browser = await puppeteer.launch({
    executablePath,
    userDataDir: profile,
    enableExtensions: true,
    args: [`--load-extension=${extensionPath}`],
    pipe: true,
  })
  const extension = [...(await browser.extensions()).values()].find(item => item.name === 'Foundryline Loadouts')
  assert.ok(extension, 'Chrome loaded the built extension')
  return extension
}

async function openFixturePage(url) {
  const page = await browser.newPage()
  await page.setRequestInterception(true)
  page.on('request', request => {
    void (request.isNavigationRequest() && request.url() === url
      ? request.respond({ status: 200, contentType: 'text/html', body: '<title>Extension test fixture</title>' })
      : request.abort()).catch(() => {})
  })
  await page.goto(url)
  return page
}

async function openPopup(extension, activePage) {
  await activePage.bringToFront()
  await activePage.triggerExtensionAction(extension)
  const target = await browser.waitForTarget(item => item.url() === `chrome-extension://${extension.id}/popup.html`)
  const popup = await target.asPage()
  await popup.waitForFunction(() => document.querySelector('#tab-hint')?.textContent)
  return popup
}

async function waitForStatus(popup, text) {
  await popup.waitForFunction(value => document.querySelector('#status').textContent.includes(value), {}, text)
}

async function screenshot(popup, name) {
  const main = await popup.$('main')
  await main.screenshot({ path: fileURLToPath(new URL(`${name}.png`, screenshotDirectory)) })
}

async function seedBuilds(page) {
  const { decodedLoadout, ...fields } = sample
  const loadoutData = lzString.compressToEncodedURIComponent(JSON.stringify(decodedLoadout))
  await page.evaluate(async records => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('SCSPVDatabase', 1)
      request.onupgradeneeded = () => request.result.createObjectStore('vehiclesLoadout', { keyPath: 'id' })
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    await new Promise((resolve, reject) => {
      const transaction = db.transaction('vehiclesLoadout', 'readwrite')
      const store = transaction.objectStore('vehiclesLoadout')
      for (const record of records) store.put(record)
      transaction.oncomplete = resolve
      transaction.onabort = () => reject(transaction.error)
    })
    db.close()
  }, [
    { ...fields, id: 1, loadoutData },
    { ...fields, id: 2, loadoutName: 'Escort build', loadoutData },
  ])
}

try {
  let extension = await launch()
  const source = await openFixturePage(sourceUrl)
  const destination = await openFixturePage(destinationUrl)
  const unexpected = await openFixturePage(unexpectedUrl)

  let popup = await openPopup(extension, source)
  assert.equal(await popup.$eval('#tab-action', el => el.textContent), 'Load')
  assert.equal(await popup.$eval('#empty', el => el.hidden), false)
  await screenshot(popup, 'spviewer-empty')
  await popup.click('#tab-action')
  await waitForStatus(popup, 'no local loadout store yet')
  assert.deepEqual(await source.evaluate(() => indexedDB.databases()), [])
  await seedBuilds(source)
  await popup.click('#tab-action')
  await waitForStatus(popup, 'Local loadouts updated')
  assert.equal(await popup.$$eval('input:checked', items => items.length), 2)
  await screenshot(popup, 'spviewer-loaded')
  await popup.click('input')
  await popup.waitForFunction(() => document.querySelector('#selection-count').textContent === '1 selected')
  await popup.close()

  popup = await openPopup(extension, unexpected)
  assert.equal(await popup.$eval('#tab-action', el => el.hidden), true)
  assert.equal(await popup.$$eval('input:checked', items => items.length), 1)
  await screenshot(popup, 'unsupported-tab')
  await popup.close()

  popup = await openPopup(extension, destination)
  assert.equal(await popup.$eval('#tab-action', el => el.textContent), 'Add to Project')
  await popup.click('#tab-action')
  await waitForStatus(popup, 'Foundryline did not respond')
  assert.equal(await popup.$$eval('input:checked', items => items.length), 1)
  await screenshot(popup, 'foundryline-timeout')

  const received = destination.evaluate(({ offerType, ackType }) => new Promise(resolve => {
    window.addEventListener('message', function receive(event) {
      if (event.source !== window || event.origin !== location.origin || event.data?.type !== offerType) return
      window.removeEventListener('message', receive)
      const { schemaVersion, requestId } = event.data
      window.postMessage({ schemaVersion, requestId: 'unrelated', type: ackType, accepted: false }, location.origin)
      window.postMessage({ schemaVersion, requestId, type: ackType, accepted: true }, location.origin)
      resolve(event.data)
    })
  }), { offerType, ackType })
  await popup.click('#tab-action')
  await waitForStatus(popup, 'Delivered to the Foundryline preview')
  const offer = await received
  assert.deepEqual(offer.loadouts.map(item => item.displayName), ['Escort build'])
  await screenshot(popup, 'foundryline-delivered')
  await browser.close()

  extension = await launch()
  const sourceAfterRestart = await openFixturePage(sourceUrl)
  popup = await openPopup(extension, sourceAfterRestart)
  assert.equal(await popup.$$eval('input:checked', items => items.length), 1)

  await sourceAfterRestart.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open('SCSPVDatabase')
    request.onsuccess = () => {
      const db = request.result
      const transaction = db.transaction('vehiclesLoadout', 'readwrite')
      transaction.objectStore('vehiclesLoadout').put({ id: 3 })
      transaction.oncomplete = () => { db.close(); resolve() }
      transaction.onabort = () => reject(transaction.error)
    }
  }))
  await popup.click('#tab-action')
  await waitForStatus(popup, 'format is unsupported')
  assert.equal(await popup.$$eval('input:checked', items => items.length), 1)
  await popup.click('#clear')
  await waitForStatus(popup, 'Local loadouts cleared')
  assert.equal(await popup.$$eval('input', items => items.length), 0)
  await screenshot(popup, 'local-loadouts-cleared')
  const stored = await sourceAfterRestart.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open('SCSPVDatabase')
    request.onsuccess = () => {
      const db = request.result
      const transaction = db.transaction('vehiclesLoadout')
      const count = transaction.objectStore('vehiclesLoadout').count()
      transaction.oncomplete = () => { db.close(); resolve(count.result) }
      transaction.onabort = () => reject(transaction.error)
    }
  }))
  assert.equal(stored, 3, 'Clearing the extension copy leaves the source store intact')
  console.log('Chrome toolbar flow passed. Screenshots are in dist/screenshots/.')
} finally {
  if (browser?.connected) await browser.close()
  await rm(profile, { recursive: true, force: true })
}
