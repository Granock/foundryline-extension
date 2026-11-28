import assert from 'node:assert/strict'
import test from 'node:test'
import { nextVersion } from '../tooling/release-version.mjs'

test('starts future releases from the package baseline', () => {
  assert.equal(nextVersion([], 'patch', '0.1.0'), '0.1.1')
  assert.equal(nextVersion(['v0.0.8'], 'minor', '0.1.0'), '0.2.0')
})

test('uses the highest stable version tag numerically and resets the lower components', () => {
  const tags = ['v1.9.9', 'v2.0.0-rc.1', 'v1.10.3', '0.0.5', 'v00.1.0', 'backup']
  assert.equal(nextVersion(tags, 'patch', '0.1.0'), '1.10.4')
  assert.equal(nextVersion(tags, 'minor', '0.1.0'), '1.11.0')
  assert.equal(nextVersion(tags, 'major', '0.1.0'), '2.0.0')
})

test('rejects invalid versions, bump names and exceeded browser limits', () => {
  assert.throws(() => nextVersion([], 'hotfix', '0.1.0'), /Choose patch/)
  assert.throws(() => nextVersion([], 'patch', '0.1.0-beta'), /stable semantic version/)
  assert.equal(nextVersion(['v1.2.65534'], 'patch', '0.1.0'), '1.2.65535')
  assert.throws(() => nextVersion(['v1.2.65535'], 'patch', '0.1.0'), /manifest bounds/)
})
