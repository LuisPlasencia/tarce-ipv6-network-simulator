import { RING_BITS, fingerStart, isInHalfOpenInterval } from './chordIdentifiers.js';

// What a perfectly stabilized ring would look like with the peers that are currently alive and joined
export function buildIdealRing(peers) {
  const sorted = peers.slice().sort((first, second) => first.chordId - second.chordId);
  const successorOfKey = (key) => sorted.find((peer) => peer.chordId >= key) || sorted[0];
  return { sorted, successorOfKey };
}

export function computeIdealState(peer, idealRing, successorListLength) {
  const { sorted, successorOfKey } = idealRing;
  const position = sorted.findIndex((candidate) => candidate.peerId === peer.peerId);
  const successorList = [];
  for (let step = 1; step <= Math.min(successorListLength, sorted.length - 1); step += 1) {
    successorList.push(sorted[(position + step) % sorted.length]);
  }
  return {
    predecessor: sorted.length > 1 ? sorted[(position - 1 + sorted.length) % sorted.length] : null,
    successorList: successorList.length > 0 ? successorList : [peer],
    fingerNodes: Array.from({ length: RING_BITS }, (unused, index) => successorOfKey(fingerStart(peer.chordId, index)))
  };
}

// How far the real tables are from the ideal ones: wrong successors break lookups, wrong fingers only slow them down
export function measureRingHealth(chordNodes) {
  const joined = chordNodes.filter((node) => node.isJoined);
  if (joined.length === 0) {
    return { peerCount: 0, correctSuccessors: 0, correctPredecessors: 0, correctFingerShare: 1, isConsistent: true };
  }
  const idealRing = buildIdealRing(joined);
  let correctSuccessors = 0;
  let correctPredecessors = 0;
  let correctFingers = 0;
  for (const node of joined) {
    const ideal = computeIdealState(node, idealRing, 1);
    if (node.successor.peerId === ideal.successorList[0].peerId) correctSuccessors += 1;
    if ((node.predecessor?.peerId ?? null) === (ideal.predecessor?.peerId ?? null)) correctPredecessors += 1;
    node.fingers.forEach((finger, index) => {
      if (finger.node && finger.node.peerId === ideal.fingerNodes[index].peerId) correctFingers += 1;
    });
  }
  return {
    peerCount: joined.length,
    correctSuccessors,
    correctPredecessors,
    correctFingerShare: correctFingers / (joined.length * RING_BITS),
    isConsistent: correctSuccessors === joined.length
  };
}

export function idealOwnerOfKey(chordNodes, key) {
  const joined = chordNodes.filter((node) => node.isJoined);
  return joined.length > 0 ? buildIdealRing(joined).successorOfKey(key) : null;
}

export { isInHalfOpenInterval };
