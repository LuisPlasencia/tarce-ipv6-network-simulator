import { PAYMENT_STAGES, furthestStageReached, isStageAtLeast, lastPossibleStage, stageAfter } from './paymentStages.js';
import { describeCurrentPayment } from './ledgerSnapshot.js';

// Follows the user's latest payment: which stage each message or event belongs to, and which stage has
// already been told to the student (it can lag behind what has happened, so that "Next stage" skips none)
export class PaymentFollower {
  constructor(ledger) {
    this.ledger = ledger;
    this.followedTxid = null;
    this.toldStage = null;
  }

  journey() {
    const journey = describeCurrentPayment(this.ledger);
    if (journey && journey.txid !== this.followedTxid) {
      this.followedTxid = journey.txid;
      this.toldStage = PAYMENT_STAGES.SIGNED;
    }
    return journey;
  }

  isFollowedTransaction(txid) {
    const signed = this.ledger.walletService.lastSigned;
    return Boolean(signed && txid && (txid === signed.txid || txid === signed.twinTxid));
  }

  isInBlock(blockHash) {
    const signed = this.ledger.walletService.lastSigned;
    if (!signed || !blockHash) return false;
    return [signed.txid, signed.twinTxid].some((txid) => txid && this.ledger.blockStore.blocksContaining(txid).includes(blockHash));
  }

  stageOfMessage({ type, subject }) {
    if (this.isFollowedTransaction(subject?.txid)) return type === 'TX' ? PAYMENT_STAGES.MEMPOOLS : PAYMENT_STAGES.HANDED_OVER;
    return this.isInBlock(subject?.blockHash) ? PAYMENT_STAGES.SEALED : null;
  }

  stageOfEvent(event) {
    if (this.isFollowedTransaction(event.txid)) return event.kind === 'tx-refused' ? PAYMENT_STAGES.HANDED_OVER : PAYMENT_STAGES.SIGNED;
    if (this.isInBlock(event.hash)) return PAYMENT_STAGES.SEALED;
    return event.kind === 'block' && this.isConfirmation(event) ? PAYMENT_STAGES.CONFIRMED : null;
  }

  isConfirmation(event) {
    const journey = this.ledger.walletService.lastSigned ? this.journey() : null;
    const block = journey?.inclusion.block;
    return Boolean(block && event.height > block.height && event.height < block.height + journey.settledConfirmations);
  }

  // Running freely, the page shows the stages as they happen
  catchUp() {
    const journey = this.journey();
    if (journey) this.toldStage = furthestStageReached(journey);
  }

  hasReached(stage) {
    const journey = this.journey();
    return Boolean(journey) && isStageAtLeast(furthestStageReached(journey), stage);
  }

  markTold(stage) {
    this.toldStage = stage;
  }

  // Null when there is nothing left to tell: no payment yet, or its journey is over
  nextStage() {
    const journey = this.journey();
    if (!journey || isStageAtLeast(this.toldStage, lastPossibleStage(journey))) return null;
    return stageAfter(this.toldStage);
  }

  describe() {
    return { toldStage: this.journey() ? this.toldStage : null, nextStage: this.nextStage() };
  }
}
