const CHECK_INTERVAL_SECONDS = 0.1;
const MAXIMUM_WATCH_SECONDS = 120;

function remembers(node, peerId) {
  return node.predecessor?.peerId === peerId
    || node.successorList.some((peer) => peer.peerId === peerId)
    || node.fingers.some((finger) => finger.node?.peerId === peerId);
}

// Tells how the ring finds out that a peer has gone: who notices first and when nobody remembers it any more.
// A peer that leaves warns its neighbours; one that fails is only discovered when it does not answer
export class DepartureWatcher {
  constructor({ scheduler, peerNetwork, onNoticed, onForgotten }) {
    this.scheduler = scheduler;
    this.peerNetwork = peerNetwork;
    this.onNoticed = onNoticed;
    this.onForgotten = onForgotten;
    this.departureByPeerId = new Map();
  }

  watch(peerId, isFailure) {
    const departure = { peerId, isFailure, startedAt: this.scheduler.now(), isNoticed: false };
    this.departureByPeerId.set(peerId, departure);
    this.scheduleCheck(departure);
  }

  // A peer has given up waiting for an answer
  noteSilence(askerPeerId, silentPeerId) {
    const departure = this.departureByPeerId.get(silentPeerId);
    if (!departure || departure.isNoticed || this.peerNetwork.isOnline(silentPeerId)) return;
    departure.isNoticed = true;
    this.onNoticed({ askerPeerId, silentPeerId, seconds: this.scheduler.now() - departure.startedAt });
  }

  scheduleCheck(departure) {
    this.scheduler.schedule(CHECK_INTERVAL_SECONDS, () => {
      const { peerId } = departure;
      const seconds = this.scheduler.now() - departure.startedAt;
      if (this.departureByPeerId.get(peerId) !== departure || this.peerNetwork.isOnline(peerId) || seconds > MAXIMUM_WATCH_SECONDS) return;
      if (this.peerNetwork.joinedNodes().some((node) => remembers(node, peerId))) {
        this.scheduleCheck(departure);
        return;
      }
      this.departureByPeerId.delete(peerId);
      this.onForgotten({ peerId, isFailure: departure.isFailure, seconds });
    });
  }
}
