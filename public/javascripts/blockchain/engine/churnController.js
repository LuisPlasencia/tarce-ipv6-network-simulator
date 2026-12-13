const MINIMUM_ONLINE_PEERS = 3;

// Automatic churn: peers come and go at random, some leaving politely and some simply failing
export class ChurnController {
  constructor({ scheduler, random, peerNetwork, onChurn }) {
    this.scheduler = scheduler;
    this.random = random;
    this.peerNetwork = peerNetwork;
    this.onChurn = onChurn;
    this.eventsPerMinute = 0;
    this.failureShare = 0.5;
    this.generation = 0;
  }

  configure({ eventsPerMinute, failureShare }) {
    this.eventsPerMinute = eventsPerMinute;
    this.failureShare = failureShare ?? this.failureShare;
    this.generation += 1;
    if (eventsPerMinute > 0) {
      this.scheduleNext(this.generation);
    }
  }

  scheduleNext(generation) {
    this.scheduler.schedule(this.random.exponential(60 / this.eventsPerMinute), () => {
      if (generation !== this.generation) {
        return;
      }
      this.runOneEvent();
      this.scheduleNext(generation);
    });
  }

  runOneEvent() {
    const online = this.peerNetwork.terminals.filter((terminal) => !terminal.isVirtual && this.peerNetwork.isOnline(terminal.id));
    const offline = this.peerNetwork.terminals.filter((terminal) => !terminal.isVirtual && !this.peerNetwork.isOnline(terminal.id));
    const shouldDepart = online.length > MINIMUM_ONLINE_PEERS && (offline.length === 0 || this.random.chance(0.5));
    if (shouldDepart) {
      const peer = this.random.pick(online);
      const isFailure = this.random.chance(this.failureShare);
      if (isFailure) {
        this.peerNetwork.fail(peer.id);
      } else {
        this.peerNetwork.leave(peer.id);
      }
      this.onChurn({ kind: isFailure ? 'fail' : 'leave', peerId: peer.id });
    } else if (offline.length > 0) {
      const peer = this.random.pick(offline);
      this.peerNetwork.join(peer.id);
      this.onChurn({ kind: 'join', peerId: peer.id });
    }
  }
}
