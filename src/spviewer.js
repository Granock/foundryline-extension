import lzString from 'lz-string'
import {
  jsonSize, maxPathDepth, maxSlots, maxSnapshotBytes, maxStagedLoadouts, maxSubcomponentQualities,
} from './contract.js'

const maxEncodedLength = 768 * 1024
const maxDecodedLength = 8 * 1024 * 1024
const groups = {
  selectedPilotWeapons: 'pilotWeaponsPorts',
  selectedMannedTurret: 'mannedTurretPorts',
  selectedRemoteTurret: 'remoteTurretPorts',
  selectedPDCTurret: 'pdcTurretPorts',
  selectedMissilesRacks: 'missilesRackPorts',
  selectedEMP: 'empPorts',
  selectedQED: 'qedPorts',
  selectedMining: 'miningPorts',
  selectedSalvage: 'salvagePorts',
  selectedRefueling: null,
  selectedUtility: 'utilityPorts',
  selectedShields: 'shieldPorts',
  selectedCoolers: 'coolerPorts',
  selectedLifeSupport: 'lifeSupportPorts',
  selectedFlightBlade: 'flightBladePorts',
  selectedRadar: 'radarPorts',
  selectedOrePod: null,
  selectedCargoFuelTank: null,
  selectedModule: 'modulePorts',
  selectedPaints: 'paintPorts',
  selectedFlairs: 'flairPorts',
  selectedPowerPlants: 'powerplantPorts',
  selectedQuantumDrive: 'quantumdrivePorts',
}

export function normalizeSnapshot(records) {
  const loadouts = records.map(normalizeLoadout)
  if (jsonSize(loadouts) > maxSnapshotBytes) throw new Error('snapshot-too-large')
  return loadouts
}

function normalizeLoadout(row) {
  const displayName = readText(row?.loadoutName, 160)
  const className = readText(row?.vehicleClassName, 160)
  if (!displayName || !className || typeof row.loadoutData !== 'string' || !row.loadoutData) {
    throw new Error('unsupported-data')
  }
  if (row.loadoutData.length > maxEncodedLength) throw new Error('snapshot-too-large')
  if (!/^[A-Za-z0-9+$ -]+$/.test(row.loadoutData)) throw new Error('unsupported-data')

  const decoded = lzString.decompressFromEncodedURIComponent(row.loadoutData)
  if (!decoded) throw new Error('unsupported-data')
  if (decoded.length > maxDecodedLength) throw new Error('snapshot-too-large')

  let data
  try {
    data = JSON.parse(decoded)
  } catch {
    throw new Error('unsupported-data')
  }
  if (!data || !Object.keys(groups).some(key => Object.hasOwn(data, key))) {
    throw new Error('unsupported-data')
  }

  const slotChoices = []
  for (const [selectionField, portsField] of Object.entries(groups)) {
    const selections = data[selectionField]
    if (selections == null) continue
    if (typeof selections !== 'object' || Array.isArray(selections)) throw new Error('unsupported-data')

    const matches = indexPorts(portsField ? data[portsField] : undefined, selections)
    for (const [key, selection] of Object.entries(selections)) {
      const component = componentIdentity(selection)
      if (selection !== null && !component) continue
      const candidates = matches.get(key)
      const position = candidates?.length === 1 ? candidates[0] : undefined
      const sourceSlotKey = readText(`${selectionField}:${key}`, 512)
      if (!position && !sourceSlotKey) throw new Error('unsupported-data')
      const subcomponents = component && readSubcomponents(selection, key)

      slotChoices.push({
        ...(position ?? { sourceSlotKey }),
        state: component ? 'equipped' : 'empty',
        ...(component && { component }),
        ...(subcomponents && { subcomponents }),
      })
      if (slotChoices.length > maxSlots) throw new Error('snapshot-too-large')
    }
  }

  const sourceRecordId = readText(typeof row.id === 'number' ? String(row.id) : row.id, 128)
  const shipName = readText(row.vehicleName, 160)
  const gameBuild = readText(row.patch, 64)
  const gameChannel = ['LIVE', 'PTU'].includes(row.build) ? row.build.toLowerCase() : undefined

  return {
    source: 'spviewer',
    ...(sourceRecordId && { sourceRecordId }),
    displayName,
    ...(gameBuild && { gameBuild }),
    ...(gameChannel && { gameChannel }),
    ship: { className, ...(shipName && { displayName: shipName }) },
    slotChoices,
  }
}

function indexPorts(ports, selections) {
  const matches = new Map()
  if (!Array.isArray(ports)) return matches

  function visit(port, hardpointPath, mounts, rootIndex) {
    const name = readText(port?.PortName, 160)
    if (!name) return
    const path = [...hardpointPath, name]
    if (path.length > maxPathDepth) throw new Error('unsupported-data')

    // SPViewer uses bare names for simple roots and an index plus concatenated names for its port tree.
    const indexedKey = `${rootIndex}-${path.join('')}`
    const keys = path.length === 1 ? [indexedKey, name] : [indexedKey]
    for (const key of keys) {
      if (!Object.hasOwn(selections, key)) continue
      const candidates = matches.get(key) ?? []
      candidates.push({ hardpointPath: path, ...(mounts.length > 0 && { mounts }) })
      matches.set(key, candidates)
    }

    if (!Array.isArray(port.Ports)) return
    const mount = keys.find(key => Object.hasOwn(selections, key))
    const reference = readText(port.Loadout, 320)
    const component = mount === undefined
      ? reference && { reference }
      : componentIdentity(selections[mount])
    const childMounts = component ? [...mounts, { hardpointPath: path, component }] : mounts
    for (const child of port.Ports) visit(child, path, childMounts, rootIndex)
  }

  ports.forEach((port, index) => visit(port, [], [], index))
  return matches
}

function componentIdentity(value) {
  if (!value || typeof value !== 'object') return undefined
  const className = readText(value.className, 160)
  const reference = readText(value.reference, 320)
  if (!className && !reference) return undefined
  return { ...(className && { className }), ...(reference && { reference }) }
}

function readSubcomponents(selection, key) {
  const values = selection[`craftProperties_${key}`]
  const slots = selection.stdItem?.Crafting?.Slots
  if (!values || typeof values !== 'object' || !Array.isArray(slots) ||
      slots.length === 0 || slots.length > maxSubcomponentQualities) return undefined

  const names = slots.map(slot => readText(slot?.SlotName, 160))
  if (new Set(names).size !== names.length || names.some(name =>
    !name || name === 'globalQuality' || !Object.hasOwn(values, name),
  )) return undefined

  const parts = names.map(name => ({ name, quality: values[name] }))
  return parts.every(({ quality }) => Number.isInteger(quality) && quality >= 0 && quality <= 1000)
    ? parts
    : undefined
}

function readText(value, maxLength) {
  if (typeof value !== 'string') return undefined
  const text = value.trim()
  return text && text.length <= maxLength ? text : undefined
}

export async function readStoredLoadouts(databaseFactory) {
  // Opening a missing database would normally create it. Abort that upgrade immediately.
  const database = await new Promise((resolve, reject) => {
    const request = databaseFactory.open('SCSPVDatabase')
    request.onupgradeneeded = () => {
      request.transaction.abort()
      reject(new Error('missing-store'))
    }
    request.onerror = () => reject(new Error('read-failed'))
    request.onblocked = () => reject(new Error('read-failed'))
    request.onsuccess = () => resolve(request.result)
  })

  try {
    if (!database.objectStoreNames.contains('vehiclesLoadout')) throw new Error('missing-store')
    const records = await new Promise((resolve, reject) => {
      const transaction = database.transaction('vehiclesLoadout', 'readonly')
      const request = transaction.objectStore('vehiclesLoadout').getAll(undefined, maxStagedLoadouts + 1)
      transaction.oncomplete = () => resolve(request.result)
      transaction.onabort = () => reject(new Error('read-failed'))
    })
    if (records.length > maxStagedLoadouts) throw new Error('snapshot-too-large')
    return normalizeSnapshot(records)
  } finally {
    database.close()
  }
}
