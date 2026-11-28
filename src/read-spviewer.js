import { spviewerOrigin } from './origins.js'
import { readStoredLoadouts } from './spviewer.js'

const expectedErrors = new Set(['missing-store', 'read-failed', 'snapshot-too-large', 'unsupported-data'])

export async function readFromSpviewer() {
  if (window.top !== window || location.origin !== spviewerOrigin) {
    return { error: 'tab-changed' }
  }

  try {
    return { loadouts: await readStoredLoadouts(window.indexedDB) }
  } catch (error) {
    return { error: expectedErrors.has(error?.message) ? error.message : 'read-failed' }
  }
}
