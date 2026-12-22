// Plays the simulation until the followed journey reaches its next stage. The follower knows the journey:
// which stage comes next, at what speed it is best watched and when it can no longer be reached
export class GuidedAdvancer {
  constructor({ follower, getNow }) {
    this.follower = follower;
    this.getNow = getNow;
    this.goalStage = null;
    this.startedAt = 0;
  }

  get isActive() {
    return this.goalStage !== null;
  }

  start() {
    this.goalStage = this.follower.nextStage();
    this.startedAt = this.getNow();
    if (this.isActive) {
      this.follower.begin(this.goalStage);
    }
    return this.isActive;
  }

  cancel() {
    this.goalStage = null;
  }

  playbackSpeed() {
    return this.follower.playbackSpeed(this.goalStage);
  }

  // Returns the outcome once the stage is reached (or is stuck), null while it is still on its way
  check() {
    const goalStage = this.goalStage;
    if (this.follower.hasReached(goalStage)) {
      this.follower.markTold(goalStage);
      this.cancel();
      return { reachedStage: goalStage, stuckStage: null };
    }
    if (this.follower.isStuck(goalStage, this.getNow() - this.startedAt)) {
      this.cancel();
      return { reachedStage: null, stuckStage: goalStage };
    }
    return null;
  }
}
