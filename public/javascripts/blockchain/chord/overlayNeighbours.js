import { clockwiseDistance, isInOpenInterval } from './chordIdentifiers.js';

// Distinct peers a node points to (successor and fingers), in clockwise order from the node
export function listDistinctFingers(node) {
  const byPeerId = new Map();
  for (const reference of [node.successorList[0], ...node.fingers.map((finger) => finger.node)]) {
    if (reference && reference.peerId !== node.peerId) {
      byPeerId.set(reference.peerId, reference);
    }
  }
  return [...byPeerId.values()].sort((first, second) => clockwiseDistance(node.chordId, first.chordId) - clockwiseDistance(node.chordId, second.chordId));
}

// Every peer the node keeps a link to: successor list, fingers and predecessor
export function listOverlayNeighbours(node) {
  const byPeerId = new Map(listDistinctFingers(node).map((reference) => [reference.peerId, reference]));
  for (const reference of [...node.successorList, node.predecessor]) {
    if (reference && reference.peerId !== node.peerId) {
      byPeerId.set(reference.peerId, reference);
    }
  }
  return [...byPeerId.values()];
}

// El-Ansary broadcast: each finger inside (node, limit) gets the message and takes charge of the arc up to the next
// finger. With correct fingers every peer receives it exactly once, in O(log N) rounds. The origin uses limit = itself
export function planChordBroadcast(node, limit) {
  const fingers = listDistinctFingers(node).filter((reference) => isInOpenInterval(reference.chordId, node.chordId, limit));
  return fingers.map((reference, index) => ({ peer: reference, limit: index + 1 < fingers.length ? fingers[index + 1].chordId : limit }));
}
