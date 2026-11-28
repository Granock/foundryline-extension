const stableVersion = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/
const browserVersionLimit = 65535

function parseVersion(value) {
  const match = stableVersion.exec(value)
  return match ? match.slice(1).map(Number) : null
}

/** Advances the newest stable release tag or package baseline within browser manifest limits. */
export function nextVersion(tags, bump, baseline) {
  const index = ['major', 'minor', 'patch'].indexOf(bump)
  if (index === -1) throw new Error('Choose patch, minor or major')

  let current = parseVersion(baseline)
  if (!current) throw new Error('The package version must be a stable semantic version')

  for (const tag of tags) {
    if (!tag.startsWith('v')) continue
    const candidate = parseVersion(tag.slice(1))
    if (!candidate) continue
    const difference = candidate[0] - current[0] || candidate[1] - current[1] || candidate[2] - current[2]
    if (difference > 0) current = candidate
  }

  const next = current.map((value, part) => part < index ? value : part === index ? value + 1 : 0)
  if (next.some(part => !Number.isSafeInteger(part) || part > browserVersionLimit)) {
    throw new Error('Release version exceeds browser manifest bounds')
  }
  return next.join('.')
}
