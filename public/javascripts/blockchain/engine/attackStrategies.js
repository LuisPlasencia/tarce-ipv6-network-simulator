import { createSignedTransaction } from '../ledger/transaction.js';

const GIVE_UP_DEFICIT = 5;
const OUTCOME_CHECK_SECONDS = 3;
const EVALUATION_PERIOD_SECONDS = 0.5;
const ATTACK_FEE = 5;

// Publishes every block at once, like everybody else
export class HonestStrategy {
  constructor(attacker) {
    this.attacker = attacker;
    this.name = 'honest';
  }

  onPrivateBlock(entry) {
    this.attacker.publish([entry]);
    this.attacker.restart();
  }

  onPublicTip() {
    this.attacker.adoptPublic();
  }
}

// Eyal and Sirer: keep found blocks secret and release them just in time to make honest work go to waste
export class SelfishStrategy {
  constructor(attacker, { startHeight }) {
    this.attacker = attacker;
    this.name = 'selfish';
    this.startHeight = startHeight;
    this.isTie = false;
    this.releases = 0;
  }

  onPrivateBlock(entry) {
    if (this.isTie) {
      // It won the race on its own branch: publish at once and go back to normal
      this.attacker.privateEntries.push(entry);
      this.attacker.publishAll();
      this.isTie = false;
      this.attacker.adoptPublic();
      return;
    }
    this.attacker.withhold(entry);
  }

  onPublicTip() {
    const attacker = this.attacker;
    const publicTip = attacker.publicTip();
    if (this.isTie || attacker.privateEntries.length === 0) {
      this.isTie = false;
      attacker.adoptPublic();
      return;
    }
    const lead = attacker.privateTip.height - publicTip.height;
    if (lead < 0) {
      attacker.adoptPublic();
    } else if (lead === 0) {
      // Same height: reveal its block and race, mining on its own branch
      attacker.publishAll();
      this.releases += 1;
      this.isTie = true;
      attacker.restart();
    } else if (lead === 1) {
      // One ahead: reveal everything, the honest block is orphaned
      attacker.publishAll();
      this.releases += 1;
      attacker.adoptPublic();
    } else {
      // Far ahead: reveal just enough to match the public chain and keep the rest
      attacker.publishUpToHeight(publicTip.height);
      this.releases += 1;
    }
  }
}

// Pays a merchant in public while secretly mining a branch where the same coins go to an accomplice; once the
// merchant has seen enough confirmations and the secret branch is longer, the branch is published
export class DoubleSpendStrategy {
  constructor(attacker, { merchantPeerId, accompliceTerminalId, amount, confirmations, attackerShare, relay, tracker, scheduler, onFinished }) {
    Object.assign(this, { attacker, merchantPeerId, accompliceTerminalId, amount, confirmations, attackerShare, relay, tracker, scheduler, onFinished });
    this.name = 'double-spend';
    this.phase = 'racing';
    this.startedAt = scheduler.now();
    this.merchantAcceptedAt = null;
  }

  start() {
    const attacker = this.attacker;
    this.forkEntry = attacker.publicTip();
    const wallet = attacker.wallets.walletOf(attacker.peerId);
    const account = this.forkEntry.state.get(wallet.address);
    const nonce = account.nonce;
    this.amount = Math.min(this.amount, account.balance - ATTACK_FEE);
    if (this.amount < 1) {
      this.finish('no-funds', this.lengths());
      return;
    }
    const merchantAddress = attacker.wallets.walletOf(this.merchantPeerId).address;
    const accompliceAddress = attacker.wallets.walletOf(this.accompliceTerminalId).address;
    this.payment = createSignedTransaction(wallet, { to: merchantAddress, amount: this.amount, fee: ATTACK_FEE, nonce });
    this.refund = createSignedTransaction(wallet, { to: accompliceAddress, amount: this.amount, fee: ATTACK_FEE, nonce });
    attacker.privateEntries = [];
    attacker.privateTip = this.forkEntry;
    this.tracker.startTransaction(this.payment, { originPeerId: attacker.peerId, clientTerminalId: null, startedAt: this.scheduler.now(), kind: 'attack-payment' });
    this.relay.originate(attacker.peerId, this.payment);
    attacker.restart();
    this.scheduleEvaluation();
  }

  selectTransactions() {
    return this.attacker.privateEntries.length === 0 ? [this.refund] : [];
  }

  scheduleEvaluation() {
    this.scheduler.schedule(EVALUATION_PERIOD_SECONDS, () => {
      if (this.phase !== 'racing') return;
      this.evaluate();
      this.scheduleEvaluation();
    });
  }

  merchantConfirmations() {
    const chainView = this.attacker.ledgerPeers.get(this.merchantPeerId).chainView;
    return Math.max(0, ...this.attacker.blockStore.blocksContaining(this.payment.txid).map((hash) => chainView.confirmationsOf(hash)));
  }

  lengths() {
    if (!this.forkEntry) return { publicLength: 0, privateLength: 0 };
    return {
      publicLength: this.attacker.publicTip().height - this.forkEntry.height,
      privateLength: this.attacker.miningBase().height - this.forkEntry.height
    };
  }

  onPrivateBlock(entry) {
    this.attacker.withhold(entry);
    this.evaluate();
  }

  onPublicTip() {
    this.evaluate();
  }

  evaluate() {
    if (this.phase !== 'racing') return;
    const { publicLength, privateLength } = this.lengths();
    if (this.merchantAcceptedAt === null && this.merchantConfirmations() >= this.confirmations) {
      this.merchantAcceptedAt = this.scheduler.now();
    }
    if (this.merchantAcceptedAt !== null && privateLength > publicLength) {
      this.phase = 'published';
      this.publishedLengths = { publicLength, privateLength };
      this.attacker.publishAll();
      this.scheduler.schedule(OUTCOME_CHECK_SECONDS, () => this.checkOutcome());
    } else if (publicLength - privateLength >= GIVE_UP_DEFICIT) {
      this.finish('gave-up', { publicLength, privateLength });
    }
  }

  checkOutcome() {
    const merchantChain = this.attacker.ledgerPeers.get(this.merchantPeerId).chainView;
    const refundConfirmations = Math.max(0, ...this.attacker.blockStore.blocksContaining(this.refund.txid).map((hash) => merchantChain.confirmationsOf(hash)));
    const isSuccess = this.merchantConfirmations() === 0 && refundConfirmations > 0;
    this.finish(isSuccess ? 'success' : 'overtaken', this.publishedLengths);
  }

  finish(outcome, lengths) {
    this.phase = outcome;
    this.onFinished({
      outcome,
      attackerShare: this.attackerShare,
      confirmations: this.confirmations,
      startedAt: this.startedAt,
      finishedAt: this.scheduler.now(),
      merchantAcceptedAt: this.merchantAcceptedAt,
      ...lengths
    });
  }

  describe() {
    return {
      phase: this.phase,
      confirmationsRequired: this.confirmations,
      amount: this.amount,
      merchantConfirmations: this.payment ? this.merchantConfirmations() : 0,
      merchantAccepted: this.merchantAcceptedAt !== null,
      forkHeight: this.forkEntry?.height ?? null,
      ...this.lengths(),
      paymentTxid: this.payment?.txid,
      refundTxid: this.refund?.txid,
      giveUpDeficit: GIVE_UP_DEFICIT
    };
  }
}
