export const offerType = 'foundryline.loadoutImport.offer'
export const ackType = 'foundryline.loadoutImport.ack'
export const schemaVersion = 1
export const maxStagedLoadouts = 100
export const maxOfferedLoadouts = 20
export const maxSlots = 256
export const maxPathDepth = 12
export const maxSubcomponentQualities = 64
export const maxOfferBytes = 512 * 1024
export const maxSnapshotBytes = 4 * 1024 * 1024

export function makeOffer(requestId, loadouts) {
  if (loadouts.length === 0 || loadouts.length > maxOfferedLoadouts) {
    throw new Error('offer-count')
  }

  const offer = { type: offerType, schemaVersion, requestId, loadouts }
  if (jsonSize(offer) > maxOfferBytes) throw new Error('offer-too-large')
  return offer
}

export function jsonSize(value) {
  return new TextEncoder().encode(JSON.stringify(value)).byteLength
}
