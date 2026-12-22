import { PAYMENT_STAGES } from './paymentStages.js';

// Simulated seconds per real second in each stage: messages take milliseconds and need slow motion, mining
// takes tens of seconds and needs fast forward
const PLAYBACK_SPEED_BY_STAGE = {
  [PAYMENT_STAGES.HANDED_OVER]: 0.03,
  [PAYMENT_STAGES.MEMPOOLS]: 0.06,
  [PAYMENT_STAGES.PICKED]: 2,
  [PAYMENT_STAGES.SEALED]: 5,
  [PAYMENT_STAGES.CONFIRMED]: 5
};
const SLOW_MOTION_LIMIT_SECONDS = 0.3;
const SPEED_AFTER_SLOW_MOTION = 1;
// Once the payment is in the candidate block, time to watch the miner try nonces before the stage counts as told
const WATCH_MINING_SECONDS = 1;
const WATCH_MINING_SPEED = 0.4;
const STALLED_SECONDS_WITHOUT_MINING = 20;

// Plays the simulation until the followed payment reaches its next stage
export class StageAdvancer {
  constructor(engine) {
    this.engine = engine;
    this.follower = engine.paymentFollower;
    this.goalStage = null;
  }

  get isActive() {
    return this.goalStage !== null;
  }

  start() {
    this.goalStage = this.follower?.nextStage() ?? null;
    this.startedAt = this.engine.now();
    this.pickedAt = null;
    return this.isActive;
  }

  cancel() {
    this.goalStage = null;
  }

  elapsedSeconds() {
    return this.engine.now() - this.startedAt;
  }

  // Slow motion follows the link latency, so that the messages take the same real time at any scale
  playbackSpeed() {
    if (this.pickedAt !== null) return WATCH_MINING_SPEED;
    const speed = PLAYBACK_SPEED_BY_STAGE[this.goalStage] ?? 1;
    if (speed >= 1) return speed;
    const latencyScale = this.engine.peerNetwork.transport.latencyScale || 1;
    return this.elapsedSeconds() > SLOW_MOTION_LIMIT_SECONDS * latencyScale ? SPEED_AFTER_SLOW_MOTION : Math.min(1, speed * latencyScale);
  }

  isWatchingMining() {
    if (this.goalStage !== PAYMENT_STAGES.PICKED || this.follower.hasReached(PAYMENT_STAGES.SEALED)) return false;
    if (this.pickedAt === null) this.pickedAt = this.engine.now();
    return this.engine.now() - this.pickedAt < WATCH_MINING_SECONDS;
  }

  // Returns the outcome once the stage is reached (or can no longer be), null while it is still on its way
  check() {
    const goal = this.goalStage;
    if (this.follower.hasReached(goal)) {
      if (this.isWatchingMining()) return null;
      this.follower.markTold(goal);
      this.cancel();
      return { reachedStage: goal, isStalled: false };
    }
    const canStillMine = this.follower.ledger.mining.describe().miners.some((miner) => miner.isActive);
    if (this.elapsedSeconds() > STALLED_SECONDS_WITHOUT_MINING && !canStillMine) {
      this.cancel();
      return { reachedStage: null, isStalled: true };
    }
    return null;
  }
}
