import { BLOCK_REWARD, MAXIMUM_BLOCK_TRANSACTIONS } from '../ledger/ledgerParameters.js';
import { buildBlockTemplate, searchNonce, sealBlock } from '../ledger/blockFactory.js';
import { decodeCompactTarget, difficultyFromTarget } from '../ledger/proofOfWorkTarget.js';
import { ObservedMiner } from './observedMiner.js';

const NONCE_RANGE = 2 ** 32;

// Hybrid proof of work. Each miner's next success is drawn from an exponential with mean D / hashrate and redrawn
// whenever its tip changes (the process is memoryless, so nothing is lost). When it fires, the nonce is really
// searched, so every block carries a valid proof. The observed miner hashes for real all the time
export class MiningController {
  constructor({ peerNetwork, ledgerPeers, blockStore, wallets, scheduler, random, tracker, blockRelay, onBlockMined }) {
    this.peerNetwork = peerNetwork;
    this.ledgerPeers = ledgerPeers;
    this.blockStore = blockStore;
    this.wallets = wallets;
    this.scheduler = scheduler;
    this.random = random;
    this.tracker = tracker;
    this.blockRelay = blockRelay;
    this.onBlockMined = onBlockMined;
    this.minerByPeerId = new Map();
    this.observedMiner = null;
  }

  configure(minerSettings) {
    for (const { peerId, hashrate, isObserved } of minerSettings) {
      this.minerByPeerId.set(peerId, { peerId, hashrate, isObserved: Boolean(isObserved), generation: 0, blocksFound: 0, wasActive: false, startedAt: this.scheduler.now() });
      if (isObserved) {
        this.observedMiner = new ObservedMiner({
          peerId,
          scheduler: this.scheduler,
          buildTemplate: () => this.buildTemplate(peerId),
          onSolved: (template, solution) => this.publish(peerId, sealBlock(template, solution))
        });
      }
    }
  }

  isMiner(peerId) {
    return this.minerByPeerId.has(peerId);
  }

  isActive(miner) {
    return miner.hashrate > 0 && this.peerNetwork.isOnline(miner.peerId) && Boolean(this.peerNetwork.chordNodes.get(miner.peerId)?.isJoined);
  }

  setHashrate(peerId, hashrate) {
    const miner = this.minerByPeerId.get(peerId);
    if (!miner) return;
    miner.hashrate = hashrate;
    this.restart(miner);
  }

  onTipChanged(peerId) {
    const miner = this.minerByPeerId.get(peerId);
    if (miner) this.restart(miner);
  }

  onMembershipChange() {
    for (const miner of this.minerByPeerId.values()) {
      const isActive = this.isActive(miner);
      if (isActive !== miner.wasActive) this.restart(miner);
    }
  }

  restart(miner) {
    miner.generation += 1;
    miner.wasActive = this.isActive(miner);
    miner.startedAt = this.scheduler.now();
    if (miner.isObserved) {
      this.observedMiner.reset();
      return;
    }
    if (!miner.wasActive) return;
    const generation = miner.generation;
    const difficulty = difficultyFromTarget(decodeCompactTarget(this.blockStore.nextBitsAfter(this.ledgerPeers.get(miner.peerId).tipEntry())));
    this.scheduler.schedule(this.random.exponential(difficulty / miner.hashrate), () => {
      if (generation === miner.generation && this.isActive(miner)) this.mineStochastically(miner);
    });
  }

  // Called between simulation events: the observed miner spends that simulated time hashing
  hashBetween(fromTime, toTime) {
    if (!this.observedMiner) return;
    const miner = this.minerByPeerId.get(this.observedMiner.peerId);
    if (this.isActive(miner)) {
      this.observedMiner.hashBetween(fromTime, toTime, miner.hashrate);
    }
  }

  buildTemplate(peerId) {
    const ledgerPeer = this.ledgerPeers.get(peerId);
    const parentEntry = ledgerPeer.tipEntry();
    return buildBlockTemplate({
      parentEntry,
      transactions: ledgerPeer.mempool.selectForBlock(parentEntry.state, MAXIMUM_BLOCK_TRANSACTIONS),
      minerAddress: this.wallets.walletOf(peerId).address,
      minerPeerId: peerId,
      reward: BLOCK_REWARD,
      bits: this.blockStore.nextBitsAfter(parentEntry),
      simulatedTime: this.scheduler.now()
    });
  }

  // Hashes tried for the current block: counted for the observed miner, hash rate × time for the others
  attemptsOf(miner) {
    if (!this.isActive(miner)) return 0;
    return miner.isObserved ? this.observedMiner.roundAttempts : Math.round(miner.hashrate * (this.scheduler.now() - miner.startedAt));
  }

  // The block each miner is working on: it follows its own chain, which may lag behind the best one
  describeCandidate(peerId) {
    const observedTemplate = this.observedMiner?.peerId === peerId ? this.observedMiner.template : null;
    const ledgerPeer = this.ledgerPeers.get(peerId);
    const parentEntry = ledgerPeer.tipEntry();
    const transactions = observedTemplate?.transactions ?? ledgerPeer.mempool.selectForBlock(parentEntry.state, MAXIMUM_BLOCK_TRANSACTIONS);
    return { height: parentEntry.height + 1, txids: transactions.map((transaction) => transaction.txid) };
  }

  mineStochastically(miner) {
    const template = this.buildTemplate(miner.peerId);
    const solution = searchNonce(template, { startNonce: Math.floor(this.random.next() * NONCE_RANGE) });
    this.publish(miner.peerId, sealBlock(template, { ...solution, attempts: this.attemptsOf(miner), foundAt: this.scheduler.now() }));
  }

  publish(peerId, block) {
    const now = this.scheduler.now();
    this.minerByPeerId.get(peerId).blocksFound += 1;
    this.tracker.startBlock(block, now);
    const result = this.ledgerPeers.get(peerId).receiveBlock(block, now);
    for (const entry of result.connected) {
      this.blockRelay.announce(peerId, entry);
    }
    this.onBlockMined(peerId, block);
    if (!result.tipChange) {
      this.onTipChanged(peerId);
    }
  }

  describe() {
    const miners = [...this.minerByPeerId.values()].map(({ peerId, hashrate, isObserved, blocksFound }) => ({
      peerId, hashrate, isObserved, blocksFound, isActive: this.isActive(this.minerByPeerId.get(peerId)), attempts: this.attemptsOf(this.minerByPeerId.get(peerId))
    }));
    return {
      miners,
      networkHashrate: miners.filter((miner) => miner.isActive).reduce((total, miner) => total + miner.hashrate, 0),
      observed: this.observedMiner ? this.observedMiner.describe() : null
    };
  }
}
