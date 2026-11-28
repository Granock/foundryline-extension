import assert from 'node:assert/strict'
import test from 'node:test'
import lzString from 'lz-string'
import expectedOffer from '../fixtures/loadout-import-offer.v1.json' with { type: 'json' }
import sample from '../fixtures/spviewer-decoded.json' with { type: 'json' }
import { makeOffer, maxOfferedLoadouts } from '../src/contract.js'
import { classifyTab } from '../src/origins.js'
import { normalizeSnapshot } from '../src/spviewer.js'
import { captureDocument } from '../src/tab.js'

test('keeps exact hardpoints, replacement mount and empty versus omitted choices', () => {
  const { decodedLoadout, ...metadata } = sample
  const snapshot = normalizeSnapshot([{
    ...metadata,
    id: 12,
    loadoutData: lzString.compressToEncodedURIComponent(JSON.stringify(decodedLoadout)),
  }])
  assert.deepEqual(makeOffer(expectedOffer.requestId, snapshot), expectedOffer)
})

test('reports malformed snapshots and accepts a present, empty store', () => {
  assert.deepEqual(normalizeSnapshot([]), [])
  assert.throws(() => normalizeSnapshot([{ ...sample, loadoutData: 'not valid!' }]), /unsupported-data/)
  const invalid = lzString.compressToEncodedURIComponent('{"unrelated":"data"}')
  assert.throws(() => normalizeSnapshot([{ ...sample, loadoutData: invalid }]), /unsupported-data/)
})

test('unknown and lookalike origins cannot use either action', () => {
  assert.equal(classifyTab('https://www.spviewer.eu/performance'), 'spviewer')
  assert.equal(classifyTab('https://localhost:7143/projects'), 'foundryline')
  assert.equal(classifyTab('https://foundryline.anvilgrove.de/projects'), 'foundryline')
  for (const url of [
    undefined, 'about:blank', 'https://localhost:7144', 'http://localhost:7143',
    'https://www.spviewer.eu.example.com/', 'https://foundryline.anvilgrove.de.example.com/',
    'blob:https://www.spviewer.eu/12',
  ]) assert.equal(classifyTab(url), 'other')
})

test('the active top document must match before document-scoped injection', async () => {
  const tab = { id: 3, url: 'https://foundryline.anvilgrove.de/projects' }
  const browser = {
    tabs: { query: async () => [tab] },
    scripting: { executeScript: async ({ target }) => {
      assert.deepEqual(target, { tabId: 3, frameIds: [0] })
      return [{ frameId: 0, documentId: 'expected-document', result: tab.url }]
    } },
  }
  const { target } = await captureDocument(browser, tab, 'foundryline')
  assert.deepEqual(target, { tabId: 3, documentIds: ['expected-document'] })
  await assert.rejects(captureDocument(browser, { ...tab, url: 'https://example.com/' }, 'foundryline'), /tab-changed/)
})

test('offers are bounded by number of builds and UTF-8 size', () => {
  assert.throws(() => makeOffer('request', []), /offer-count/)
  assert.throws(() => makeOffer('request', Array(maxOfferedLoadouts + 1).fill({})), /offer-count/)
  assert.throws(() => makeOffer('request', [{ displayName: 'Ü'.repeat(300_000) }]), /offer-too-large/)
  assert.deepEqual(makeOffer('request', [{ displayName: 'Patrol' }]), {
    type: 'foundryline.loadoutImport.offer',
    requestId: 'request',
    schemaVersion: 1,
    loadouts: [{ displayName: 'Patrol' }],
  })
})
