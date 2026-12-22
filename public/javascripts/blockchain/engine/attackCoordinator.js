import { AttackerMiner } from './attackerMiner.js';
import { HonestStrategy, SelfishStrategy, DoubleSpendStrategy } from './attackStrategies.js';
import { EclipseAttack } from './eclipseAttack.js';
import { computeCatchUpProbability, computeSelfishThreshold, computeSelfishRevenueShare } from './attackTheory.js';
import { describeMinedBlock } from './minedBlockEvent.js';

const MAXIMUM_HISTORY = 12;

// Level 6: one attacking terminal that can mine dishonestly (double spend, selfish mining) or surround a victim
export class AttackCoordinator {
  constructor({ engine, ledger, settings }) {
    this.engine = engine;
    this.ledger = ledger;
    this.settings = settings;
    this.attackerShare = settings.attackerShare;
    this.history = [];
    this.selfishRuns = [];
    this.miner = new AttackerMiner({
      peerId: settings.attackerPeerId,
      peerNetwork: engine.peerNetwork,
      ledgerPeers: ledger.ledgerPeers,
      blockStore: ledger.blockStore,
      wallets: ledger.wallets,
      scheduler: engine.scheduler,
      random: engine.random,
      tracker: ledger.tracker,
      blockRelay: ledger.blockRelay,
      onBlockMined: (peerId, block) => engine.recordEvent('block', describeMinedBlock(peerId, block))
    });
    this.eclipse = new EclipseAttack({
      peerNetwork: engine.peerNetwork,
      attackerHostId: settings.attackerPeerId,
      onSybilsChanged: () => engine.recordEvent('eclipse', { peerId: settings.attackerPeerId })
    });
    this.miner.setStrategy(new HonestStrategy(this.miner));
    this.applyShare();
  }

  honestHashrate() {
    return this.ledger.mining.describe().miners.filter((miner) => miner.isActive).reduce((total, miner) => total + miner.hashrate, 0);
  }

  // The attacker's hash rate is set so that it owns the chosen share of the total
  applyShare() {
    const honest = this.honestHashrate() || this.settings.referenceHashrate;
    this.miner.setHashrate(Math.round((honest * this.attackerShare) / (1 - this.attackerShare)));
  }

  isBlackHole(peerId) {
    return this.eclipse.isSybil(peerId);
  }

  onTipChanged(peerId) {
    if (peerId === this.miner.peerId) this.miner.onPublicTipChanged();
  }

  onMembershipChange() {
    this.miner.onMembershipChange();
  }

  handleCommand(command) {
    switch (command.action) {
      case 'set-attacker-share':
        this.attackerShare = command.attackerShare;
        this.applyShare();
        return true;
      case 'launch-double-spend':
        this.launchDoubleSpend(command.confirmations);
        return true;
      case 'set-selfish':
        this.setSelfish(command.isSelfish);
        return true;
      case 'launch-eclipse':
        if (this.eclipse.launch(command.victimPeerId)) this.engine.recordEvent('eclipse', { peerId: command.victimPeerId });
        return true;
      default:
        return false;
    }
  }

  launchDoubleSpend(confirmations) {
    if (this.miner.strategy.name !== 'honest') return;
    const strategy = new DoubleSpendStrategy(this.miner, {
      merchantPeerId: this.settings.merchantPeerId,
      accompliceTerminalId: this.settings.accompliceTerminalId,
      amount: this.settings.attackAmount,
      confirmations,
      attackerShare: this.attackerShare,
      relay: this.ledger.relay,
      tracker: this.ledger.tracker,
      scheduler: this.engine.scheduler,
      onFinished: (result) => {
        this.history.push(result);
        if (this.history.length > MAXIMUM_HISTORY) this.history.shift();
        this.engine.recordEvent(result.outcome === 'success' ? 'attack-success' : 'attack-failed', { peerId: this.miner.peerId });
        this.miner.strategy = new HonestStrategy(this.miner);
        this.miner.adoptPublic();
      }
    });
    this.miner.strategy = strategy;
    this.currentDoubleSpend = strategy;
    strategy.start();
    this.engine.recordEvent('attack-started', { peerId: this.miner.peerId });
  }

  setSelfish(isSelfish) {
    if (isSelfish && this.miner.strategy.name === 'honest') {
      this.selfishRun = { startHeight: this.miner.publicTip().height, attackerShare: this.attackerShare };
      this.miner.adoptPublic();
      this.miner.setStrategy(new SelfishStrategy(this.miner, { startHeight: this.selfishRun.startHeight }));
    } else if (!isSelfish && this.miner.strategy.name === 'selfish') {
      this.selfishRun.endHeight = this.miner.publicTip().height;
      this.miner.publishAll();
      this.miner.adoptPublic();
      this.miner.setStrategy(new HonestStrategy(this.miner));
    }
  }

  // Blocks of the best chain since selfish mining started, and how many are the attacker's
  measureRevenue(bestTip) {
    if (!this.selfishRun) return null;
    let attackerBlocks = 0;
    let totalBlocks = 0;
    let cursor = bestTip;
    while (cursor && cursor.height > (this.selfishRun.endHeight ?? Infinity)) {
      cursor = this.ledger.blockStore.get(cursor.parentHash);
    }
    while (cursor && cursor.height > this.selfishRun.startHeight) {
      totalBlocks += 1;
      if (cursor.block.minerPeerId === this.miner.peerId) attackerBlocks += 1;
      cursor = this.ledger.blockStore.get(cursor.parentHash);
    }
    return { attackerBlocks, totalBlocks, share: totalBlocks > 0 ? attackerBlocks / totalBlocks : null, startHeight: this.selfishRun.startHeight };
  }

  describeMiner() {
    const miner = this.miner.describe();
    return { peerId: miner.peerId, hashrate: miner.hashrate, isObserved: false, isAttacker: true, blocksFound: miner.blocksFound, isActive: miner.isActive, attempts: miner.attempts };
  }

  describe(bestTip) {
    const honest = this.honestHashrate();
    const actualShare = honest + this.miner.hashrate > 0 ? this.miner.hashrate / (honest + this.miner.hashrate) : 0;
    return {
      attackerPeerId: this.miner.peerId,
      merchantPeerId: this.settings.merchantPeerId,
      accompliceTerminalId: this.settings.accompliceTerminalId,
      attackAmount: this.settings.attackAmount,
      attackerShare: this.attackerShare,
      actualShare,
      miner: this.miner.describe(),
      doubleSpend: this.miner.strategy.name === 'double-spend' ? this.currentDoubleSpend.describe() : null,
      history: this.history.slice(),
      theory: {
        catchUpByConfirmations: [0, 1, 2, 3, 4, 5, 6].map((confirmations) => computeCatchUpProbability(actualShare, confirmations)),
        selfishThresholds: { gammaZero: computeSelfishThreshold(0), gammaHalf: computeSelfishThreshold(0.5) },
        selfishRevenueGammaZero: actualShare < 0.5 ? computeSelfishRevenueShare(actualShare, 0) : null
      },
      selfish: this.miner.strategy.name === 'selfish' ? { ...this.measureRevenue(bestTip), releases: this.miner.strategy.releases, isTie: this.miner.strategy.isTie } : (this.selfishRun ? { ...this.measureRevenue(bestTip), finished: true } : null),
      eclipse: this.eclipse.describe()
    };
  }
}
