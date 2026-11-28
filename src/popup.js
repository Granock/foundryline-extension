import { makeOffer, maxOfferedLoadouts, maxStagedLoadouts, schemaVersion } from './contract.js'
import { classifyTab } from './origins.js'
import { captureDocument, deliverToFoundryline, getActiveTab } from './tab.js'

const browser = globalThis.browser ?? globalThis.chrome
const storageKey = 'spviewerSnapshot'
const { local } = browser.storage
const emptySnapshot = { schemaVersion, loadouts: [], selected: [] }

const tabHint = document.querySelector('#tab-hint')
const tabAction = document.querySelector('#tab-action')
const empty = document.querySelector('#empty')
const list = document.querySelector('#loadouts')
const count = document.querySelector('#selection-count')
const clear = document.querySelector('#clear')
const status = document.querySelector('#status')

const errors = {
  'tab-changed': 'The active tab changed. Reopen this popup on the intended tab.',
  'missing-store': 'SPViewer has no local loadout store yet. Save a build there first.',
  'read-failed': 'Could not read the saved SPViewer loadouts.',
  'snapshot-too-large': 'The saved loadouts exceed the local import limit.',
  'unsupported-data': 'This saved SPViewer loadout format is unsupported.',
  'offer-count': `Select between 1 and ${maxOfferedLoadouts} loadouts to send.`,
  'offer-too-large': 'Select fewer loadouts and try again.',
  'delivery-timeout': 'Foundryline did not respond. Open a Foundryline page with loadout import and try again.',
  'unsupported-version': 'Foundryline does not support this import version. Update the extension or Foundryline.',
  'invalid-payload': 'Foundryline could not read the selected loadouts.',
  'delivery-rejected': 'Foundryline could not open the import preview. Try again from Foundryline.',
}

let snapshot = emptySnapshot
let activeTab
let kind = 'other'
let busy = true

function showStatus(message, isError = false) {
  status.textContent = message
  status.dataset.error = String(isError)
}

function renderControls() {
  empty.hidden = snapshot.loadouts.length !== 0
  clear.disabled = busy || snapshot.loadouts.length === 0
  count.textContent = snapshot.loadouts.length ? `${snapshot.selected.length} selected` : ''
  tabAction.hidden = kind === 'other'
  tabAction.disabled = busy || (kind === 'foundryline' && snapshot.selected.length === 0)
  for (const choice of list.querySelectorAll('input')) choice.disabled = busy
}

function renderList() {
  const selected = new Set(snapshot.selected)
  const rows = snapshot.loadouts.map((loadout, index) => {
    const row = document.createElement('li')
    const label = document.createElement('label')
    const checkbox = document.createElement('input')
    checkbox.type = 'checkbox'
    checkbox.checked = selected.has(index)
    checkbox.addEventListener('change', () => {
      void run(async () => {
        const next = new Set(snapshot.selected)
        if (checkbox.checked) next.add(index)
        else next.delete(index)
        await store({ ...snapshot, selected: [...next] })
      }, 'Could not update the local selection.', () => {
        checkbox.checked = snapshot.selected.includes(index)
      })
    })

    const text = document.createElement('span')
    const name = document.createElement('span')
    name.className = 'name'
    name.textContent = loadout.displayName
    const metadata = document.createElement('span')
    metadata.className = 'metadata'
    const gameVersion = [loadout.gameChannel?.toUpperCase(), loadout.gameBuild].filter(Boolean).join(' ')
    metadata.textContent = [loadout.ship.displayName ?? loadout.ship.className, gameVersion].filter(Boolean).join(' · ')
    text.append(name, metadata)
    label.append(checkbox, text)
    row.append(label)
    return row
  })
  list.replaceChildren(...rows)
}

async function store(next) {
  await local.set({ [storageKey]: next })
  snapshot = next
}

async function run(action, fallback, onError) {
  if (busy) return
  busy = true
  renderControls()
  try {
    await action()
  } catch (error) {
    const message = Object.hasOwn(errors, error?.message) ? errors[error.message] : fallback
    showStatus(message, true)
    onError?.()
  } finally {
    busy = false
    renderControls()
  }
}

function readTabState() {
  kind = classifyTab(activeTab?.url)
  if (kind === 'spviewer') {
    tabAction.textContent = 'Load'
    tabHint.textContent = 'Load the builds saved in this SPViewer tab.'
  } else if (kind === 'foundryline') {
    tabAction.textContent = 'Add to Project'
    tabHint.textContent = 'Send selected builds to the import preview.'
  } else {
    tabHint.textContent = 'Open SPViewer to load builds or Foundryline to import them.'
  }
}

async function initialize() {
  try {
    activeTab = await getActiveTab(browser)
    readTabState()
    const stored = (await local.get(storageKey))[storageKey]
    if (stored?.schemaVersion === schemaVersion && Array.isArray(stored.loadouts) &&
        stored.loadouts.length <= maxStagedLoadouts && Array.isArray(stored.selected)) {
      snapshot = stored
    }
    renderList()
  } catch {
    showStatus('Could not open local loadouts.', true)
  } finally {
    busy = false
    renderControls()
  }
}

tabAction.addEventListener('click', () => {
  if (kind === 'spviewer') {
    void run(async () => {
      showStatus('Reading SPViewer loadouts…')
      const { target } = await captureDocument(browser, activeTab, kind)
      const [frame] = await browser.scripting.executeScript({
        target,
        files: ['read-spviewer.js'],
        injectImmediately: true,
      })
      if (frame?.frameId !== 0 || frame.documentId !== target.documentIds[0] || !frame.result) {
        throw new Error('tab-changed')
      }
      if (frame.result.error) throw new Error(frame.result.error)

      const { loadouts } = frame.result
      const selected = loadouts.slice(0, maxOfferedLoadouts).map((_, index) => index)
      await store({ schemaVersion, loadouts, selected })
      renderList()
      showStatus(loadouts.length ? 'Local loadouts updated.' : 'There are no saved loadouts in SPViewer.')
    }, 'Could not refresh local loadouts. The previous snapshot is still available.')
  } else if (kind === 'foundryline') {
    void run(async () => {
      showStatus('Sending selected loadouts…')
      const selected = new Set(snapshot.selected)
      const offer = makeOffer(crypto.randomUUID(), snapshot.loadouts.filter((_, index) => selected.has(index)))
      await deliverToFoundryline(browser, activeTab, offer)
      showStatus('Delivered to the Foundryline preview. Confirm there to save a goal.')
    }, 'Could not deliver to this tab. Reopen the popup on Foundryline and try again.')
  }
})

clear.addEventListener('click', () => {
  void run(async () => {
    await local.remove(storageKey)
    snapshot = emptySnapshot
    renderList()
    showStatus('Local loadouts cleared.')
  }, 'Could not clear local loadouts.')
})

void initialize()
