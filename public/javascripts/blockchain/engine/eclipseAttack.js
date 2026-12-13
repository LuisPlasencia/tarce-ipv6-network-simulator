import { computePeerChordId, P2P_PORT, ringAdd, RING_BITS } from '../chord/chordIdentifiers.js';
import { listDistinctFingers } from '../chord/overlayNeighbours.js';
import { SUCCESSOR_LIST_LENGTH } from '../chord/chordNode.js';

const MAXIMUM_ADDRESS_TRIES = 200000;

function interfaceBaseOf(prefix) {
  return prefix.split('::/')[0];
}

// Positions that put the attacker right around the victim: just before it (its predecessor, and enough peers so that
// no honest successor list reaches the victim) and at every finger start of the victim, which also gives its successors
export function planEclipsePositions(victimChordId) {
  const positions = new Set();
  for (let offset = SUCCESSOR_LIST_LENGTH; offset >= 1; offset -= 1) {
    positions.add(ringAdd(victimChordId, -offset));
  }
  for (let fingerIndex = 0; fingerIndex < RING_BITS; fingerIndex += 1) {
    positions.add(ringAdd(victimChordId, 2 ** fingerIndex));
  }
  return [...positions];
}

// Eclipse through identifier grinding: with a whole /64 the attacker tries addresses until H(IPv6 ‖ port) lands
// where it wants. If the identifier only depends on the /64 prefix, every address gives the same position
export class EclipseAttack {
  constructor({ peerNetwork, attackerHostId, onSybilsChanged }) {
    this.peerNetwork = peerNetwork;
    this.attackerHostId = attackerHostId;
    this.onSybilsChanged = onSybilsChanged;
    this.sybils = [];
    this.victimPeerId = null;
    this.addressesTried = 0;
    this.refusedCount = 0;
  }

  grindAddress(prefix, targetPosition, usedAddresses) {
    const base = interfaceBaseOf(prefix);
    const prefixOnly = this.peerNetwork.settings.idFromPrefixOnly;
    for (let attempt = 0; attempt < MAXIMUM_ADDRESS_TRIES; attempt += 1) {
      this.addressCounter = (this.addressCounter || 0x100) + 1;
      const address = `${base}::${this.addressCounter.toString(16)}`;
      this.addressesTried += 1;
      if (usedAddresses.has(address)) continue;
      if (prefixOnly || computePeerChordId(address, P2P_PORT, { prefix }) === targetPosition) {
        return address;
      }
    }
    return null;
  }

  launch(victimPeerId) {
    const host = this.peerNetwork.terminalOf(this.attackerHostId);
    const victim = this.peerNetwork.chordNodes.get(victimPeerId);
    if (!host || !victim || !this.peerNetwork.isOnline(victimPeerId)) return false;
    this.victimPeerId = victimPeerId;
    const usedAddresses = new Set(this.peerNetwork.terminals.map((terminal) => terminal.address));
    for (const targetPosition of planEclipsePositions(victim.chordId)) {
      if (this.peerNetwork.isChordIdTaken(targetPosition) && !this.peerNetwork.settings.idFromPrefixOnly) continue;
      const address = this.grindAddress(host.prefix, targetPosition, usedAddresses);
      if (!address) continue;
      usedAddresses.add(address);
      const sybilId = `S${this.sybils.length + 1}`;
      this.peerNetwork.addVirtualPeer({ id: sybilId, hostId: host.id, address, prefix: host.prefix });
      const hasJoined = this.peerNetwork.join(sybilId);
      if (!hasJoined) this.refusedCount += 1;
      this.sybils.push({ peerId: sybilId, address, targetPosition, chordId: this.peerNetwork.chordIdOf(this.peerNetwork.terminalOf(sybilId)), hasJoined });
    }
    this.onSybilsChanged();
    return true;
  }

  isSybil(peerId) {
    return this.sybils.some((sybil) => sybil.peerId === peerId && sybil.hasJoined);
  }

  // How much of the victim's view of the overlay the attacker now owns
  describe() {
    if (!this.victimPeerId) return null;
    const victim = this.peerNetwork.chordNodes.get(this.victimPeerId);
    const fingers = victim ? listDistinctFingers(victim) : [];
    const successors = victim ? victim.successorList.filter((reference) => reference.peerId !== victim.peerId) : [];
    return {
      victimPeerId: this.victimPeerId,
      victimChordId: victim?.chordId ?? null,
      sybils: this.sybils.slice(),
      addressesTried: this.addressesTried,
      refusedCount: this.refusedCount,
      idFromPrefixOnly: Boolean(this.peerNetwork.settings.idFromPrefixOnly),
      controlledFingers: fingers.filter((reference) => this.isSybil(reference.peerId)).length,
      fingerCount: fingers.length,
      controlledSuccessors: successors.filter((reference) => this.isSybil(reference.peerId)).length,
      successorCount: successors.length,
      isPredecessorControlled: Boolean(victim?.predecessor && this.isSybil(victim.predecessor.peerId))
    };
  }
}
