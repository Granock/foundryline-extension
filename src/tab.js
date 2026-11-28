import { ackType } from './contract.js'
import { classifyTab } from './origins.js'

export async function getActiveTab(browser) {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true })
  return tab
}

export async function captureDocument(browser, expectedTab, kind) {
  const tab = await getActiveTab(browser)
  if (!Number.isInteger(tab?.id) || tab.id !== expectedTab?.id ||
      tab.url !== expectedTab.url || classifyTab(tab.url) !== kind) {
    throw new Error('tab-changed')
  }

  const origin = new URL(tab.url).origin
  const [frame] = await browser.scripting.executeScript({
    target: { tabId: tab.id, frameIds: [0] },
    func: () => window.top === window ? location.href : null,
    injectImmediately: true,
  })
  if (frame?.frameId !== 0 || !frame.documentId || frame.result !== tab.url) {
    throw new Error('tab-changed')
  }

  return { tab, origin, target: { tabId: tab.id, documentIds: [frame.documentId] } }
}

export async function deliverToFoundryline(browser, expectedTab, offer) {
  const { tab, origin, target } = await captureDocument(browser, expectedTab, 'foundryline')
  const [frame] = await browser.scripting.executeScript({
    target,
    world: 'MAIN',
    injectImmediately: true,
    func: postOffer,
    args: [origin, tab.url, offer, ackType, 3000],
  })
  if (frame?.frameId !== 0 || frame.documentId !== target.documentIds[0] || !frame.result) {
    throw new Error('tab-changed')
  }
  if (frame.result !== 'accepted') throw new Error(frame.result)
}

// Browsers serialize this function when injecting it into the selected document.
export function postOffer(origin, url, offer, expectedAckType, timeoutMs) {
  if (window.top !== window || location.origin !== origin || location.href !== url) {
    return 'tab-changed'
  }

  return new Promise(resolve => {
    const finish = outcome => {
      clearTimeout(timer)
      window.removeEventListener('message', onMessage)
      window.removeEventListener('pagehide', onPageHide)
      resolve(outcome)
    }
    const onPageHide = () => finish('tab-changed')
    const onMessage = event => {
      if (event.source !== window || event.origin !== origin) return
      const ack = event.data
      if (ack?.type !== expectedAckType || ack.requestId !== offer.requestId) return
      if (location.href !== url) return finish('tab-changed')
      if (ack.schemaVersion !== offer.schemaVersion || ack.reason === 'unsupported-version') {
        return finish('unsupported-version')
      }
      if (ack.accepted === true) return finish('accepted')
      if (ack.accepted === false) {
        finish(ack.reason === 'invalid-payload' ? 'invalid-payload' : 'delivery-rejected')
      }
    }

    const timer = setTimeout(() => finish('delivery-timeout'), timeoutMs)
    window.addEventListener('message', onMessage)
    window.addEventListener('pagehide', onPageHide)
    try {
      window.postMessage(offer, origin)
    } catch {
      finish('delivery-rejected')
    }
  })
}
