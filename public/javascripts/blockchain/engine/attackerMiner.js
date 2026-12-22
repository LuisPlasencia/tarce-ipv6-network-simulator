import { BLOCK_REWARD, MAXIMUM_BLOCK_TRANSACTIONS } from '../ledger/ledgerParameters.js';
import { buildBlockTemplate, searchNonce, sealBlock } from '../ledger/blockFactory.js';
import { decodeCompactTarget, difficultyFromTarget } from '../ledger/proofOfWorkTarget.js';

const NONCE_RANGE = 2 ** 32;

// A miner that may keep its blocks to itself: it mines on a private tip and a strategy decides when to publish
export class AttackerMiner {
  constructor({ peerId, peerNetwork, ledgerPeers, blockStore, wallets, scheduler, random, tracker, blockRelay, onBlockMined }) {
    Object.assign(this, { peerId, peerNetwork, ledgerPeers, blockStore, wallets, scheduler, random, tracker, blockRelay, onBlockMined });
    this.hashrate = 0;
    this.generation = 0;
    this.startedAt = scheduler.now();
    this.wasActive = false;
    this.blocksFound = 0;
    this.privateEntries = [];
    this.privateTip = null;
    this.isPublishing = false;
    this.strategy = null;
  }

  setStrategy(strategy) {
    this.strategy = strategy;
    this.restart();
  }

  setHashrate(hashrate) {
    this.hashrate = hashrate;
    this.restart();
  }

  ledgerPeer() {
    return this.ledgerPeers.get(this.peerId);
  }

  publicTip() {
    return this.ledgerPeer().tipEntry();
  }

  miningBase() {
    return this.privateTip || this.publicTip();
  }

  isActive() {
    return this.hashrate > 0 && this.peerNetwork.isOnline(this.peerId) && Boolean(this.peerNetwork.chordNodes.get(this.peerId)?.isJoined);
  }

  restart() {
    this.startedAt = this.scheduler.now();
    this.scheduleNextBlock();
  }

  // Redrawing the moment of its next block does not lose attempts: the process has no memory
  scheduleNextBlock() {
    this.generation += 1;
    this.wasActive = this.isActive();
    if (!this.isActive() || !this.strategy) return;
    const generation = this.generation;
    const difficulty = difficultyFromTarget(decodeCompactTarget(this.blockStore.nextBitsAfter(this.miningBase())));
    this.scheduler.schedule(this.random.exponential(difficulty / this.hashrate), () => {
      if (generation === this.generation && this.isActive()) this.mineBlock();
    });
  }

  // Hash rate × time on the current block, like the honest miners that are not observed
  attempts() {
    return this.isActive() ? Math.round(this.hashrate * (this.scheduler.now() - this.startedAt)) : 0;
  }

  selectTransactions(parentEntry) {
    return this.strategy.selectTransactions?.(parentEntry) ?? this.ledgerPeer().mempool.selectForBlock(parentEntry.state, MAXIMUM_BLOCK_TRANSACTIONS);
  }

  mineBlock() {
    const parentEntry = this.miningBase();
    const transactions = this.selectTransactions(parentEntry);
    const template = buildBlockTemplate({
      parentEntry,
      transactions,
      minerAddress: this.wallets.walletOf(this.peerId).address,
      minerPeerId: this.peerId,
      reward: BLOCK_REWARD,
      bits: this.blockStore.nextBitsAfter(parentEntry),
      simulatedTime: this.scheduler.now()
    });
    const solution = searchNonce(template, { startNonce: Math.floor(this.random.next() * NONCE_RANGE) });
    const block = sealBlock(template, { ...solution, attempts: this.attempts(), foundAt: this.scheduler.now() });
    const { entry } = this.blockStore.validate(block);
    if (!entry) {
      this.restart();
      return;
    }
    this.blocksFound += 1;
    this.strategy.onPrivateBlock(entry);
  }

  // Keeps the block secret and goes on mining on top of it
  withhold(entry) {
    this.privateEntries.push(entry);
    this.privateTip = entry;
    this.restart();
  }

  // Hands blocks to its own peer, which announces them like any other block
  publish(entries) {
    this.isPublishing = true;
    const now = this.scheduler.now();
    for (const entry of entries) {
      this.tracker.startBlock(entry.block, now);
      const result = this.ledgerPeer().receiveBlock(entry.block, now);
      for (const connected of result.connected) {
        this.blockRelay.announce(this.peerId, connected);
      }
      this.onBlockMined(this.peerId, entry.block);
    }
    const published = new Set(entries.map((entry) => entry.block.hash));
    this.privateEntries = this.privateEntries.filter((entry) => !published.has(entry.block.hash));
    this.isPublishing = false;
  }

  publishAll() {
    this.publish(this.privateEntries.slice());
  }

  publishUpToHeight(height) {
    this.publish(this.privateEntries.filter((entry) => entry.height <= height));
  }

  // Gives up its own branch and mines on the public tip again
  adoptPublic() {
    this.privateEntries = [];
    this.privateTip = null;
    this.restart();
  }

  onPublicTipChanged() {
    if (this.isPublishing || !this.strategy) return;
    this.strategy.onPublicTip();
  }

  onMembershipChange() {
    if (this.isActive() !== this.wasActive) this.restart();
    else this.scheduleNextBlock();
  }

  // The block it is working on, which may hang from a secret branch
  describeCandidate() {
    const parentEntry = this.miningBase();
    return {
      height: parentEntry.height + 1,
      txids: this.selectTransactions(parentEntry).map((transaction) => transaction.txid),
      isSecret: this.privateTip !== null
    };
  }

  describe() {
    const publicTip = this.publicTip();
    return {
      peerId: this.peerId,
      hashrate: this.hashrate,
      blocksFound: this.blocksFound,
      isActive: this.isActive(),
      attempts: this.attempts(),
      strategy: this.strategy?.name ?? null,
      privateBlockCount: this.privateEntries.length,
      privateHeight: this.privateTip ? this.privateTip.height : publicTip.height,
      publicHeight: publicTip.height,
      privateHashes: this.privateEntries.map((entry) => entry.block.hash)
    };
  }
}
