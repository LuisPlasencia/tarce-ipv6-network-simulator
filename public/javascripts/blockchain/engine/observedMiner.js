import { createHeaderHasher, bytesToHex } from '../crypto/sha256.js';
import { serializeHeader } from '../ledger/blockHeader.js';
import { decodeCompactTarget, targetToBytes, hashMeetsTarget, countLeadingZeroBits, targetToHex } from '../ledger/proofOfWorkTarget.js';

const TEMPLATE_REFRESH_SECONDS = 5;
const RECENT_ATTEMPTS_SHOWN = 6;

// The miner shown live: it really hashes, at its hash rate in simulated time, between the events of the simulation.
// Its blocks are found when an actual double SHA-256 falls below the target, not when a random draw says so
export class ObservedMiner {
  constructor({ peerId, buildTemplate, scheduler, onSolved }) {
    this.peerId = peerId;
    this.buildTemplate = buildTemplate;
    this.scheduler = scheduler;
    this.onSolved = onSolved;
    this.generation = 0;
    this.totalAttempts = 0;
    this.reset();
  }

  reset() {
    this.generation += 1;
    this.template = null;
    this.isSolutionPending = false;
    this.fractionalAttempts = 0;
    this.roundAttempts = 0;
    this.recentAttempts = [];
  }

  prepareTemplate() {
    this.template = this.buildTemplate();
    this.templateBuiltAt = this.scheduler.now();
    this.hashWithNonce = createHeaderHasher(serializeHeader(this.template.header));
    this.target = decodeCompactTarget(this.template.header.bits);
    this.targetBytes = targetToBytes(this.target);
    this.nextNonce = 0;
    this.templateAttempts = 0;
    this.best = null;
  }

  hashBetween(fromTime, toTime, hashrate) {
    if (this.isSolutionPending || hashrate <= 0 || toTime <= fromTime) return;
    if (!this.template || fromTime - this.templateBuiltAt >= TEMPLATE_REFRESH_SECONDS) {
      this.prepareTemplate();
    }
    const budget = this.fractionalAttempts + (toTime - fromTime) * hashrate;
    const attemptCount = Math.floor(budget);
    this.fractionalAttempts = budget - attemptCount;
    for (let index = 0; index < attemptCount; index += 1) {
      const nonce = this.nextNonce;
      this.nextNonce = (this.nextNonce + 1) >>> 0;
      const hashBytes = this.hashWithNonce(nonce);
      this.templateAttempts += 1;
      this.totalAttempts += 1;
      this.roundAttempts += 1;
      const zeroBits = countLeadingZeroBits(hashBytes);
      if (!this.best || zeroBits > this.best.zeroBits) {
        this.best = { nonce, hash: bytesToHex(hashBytes), zeroBits };
      }
      const isWinner = hashMeetsTarget(hashBytes, this.targetBytes);
      if (isWinner || index >= attemptCount - RECENT_ATTEMPTS_SHOWN) {
        this.rememberAttempt(nonce, hashBytes, zeroBits, isWinner);
      }
      if (isWinner) {
        this.scheduleSolution(fromTime + (index + 1) / hashrate, nonce, bytesToHex(hashBytes));
        return;
      }
    }
  }

  rememberAttempt(nonce, hashBytes, zeroBits, isWinner) {
    this.recentAttempts.push({ nonce, hash: bytesToHex(hashBytes), zeroBits, isWinner });
    if (this.recentAttempts.length > RECENT_ATTEMPTS_SHOWN) this.recentAttempts.shift();
  }

  scheduleSolution(solvedAt, nonce, hash) {
    this.isSolutionPending = true;
    const generation = this.generation;
    const template = this.template;
    const attempts = this.roundAttempts;
    this.scheduler.scheduleAt(solvedAt, () => {
      if (generation === this.generation) {
        this.onSolved(template, { nonce, hash, attempts, foundAt: solvedAt });
      }
    });
  }

  describe() {
    if (!this.template) {
      return { peerId: this.peerId, isActive: false, totalAttempts: this.totalAttempts };
    }
    return {
      peerId: this.peerId,
      isActive: true,
      height: this.template.height,
      header: this.template.header,
      transactionCount: this.template.transactions.length,
      transactions: this.template.transactions.map(({ txid, from, to, amount, fee, nonce }) => ({ txid, from, to, amount, fee, nonce })),
      coinbaseAmount: this.template.coinbase.amount,
      fees: this.template.fees,
      targetHex: targetToHex(this.target),
      targetZeroBits: countLeadingZeroBits(this.targetBytes),
      nextNonce: this.nextNonce,
      templateAttempts: this.templateAttempts,
      totalAttempts: this.totalAttempts,
      best: this.best,
      recentAttempts: this.recentAttempts.slice(),
      isSolutionPending: this.isSolutionPending
    };
  }
}
