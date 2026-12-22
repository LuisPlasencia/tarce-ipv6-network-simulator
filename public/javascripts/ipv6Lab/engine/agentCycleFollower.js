import { AGENT_STAGES, JOURNEY_KINDS, STAGE_ORDER_BY_KIND, isStageAtLeast, stageAfter } from './journeyStages.js';
import { CARD_STATUSES } from './zeroTouchAgents.js';

const STAGE_ORDER = STAGE_ORDER_BY_KIND[JOURNEY_KINDS.AGENTS];
const WATCH_ACTION_SECONDS = 1.2;
const QUIET_NETWORK_SECONDS = 25;
const LONGEST_VERIFICATION_SECONDS = 60;
const PLAYBACK_SPEED_BY_STAGE = { [AGENT_STAGES.OBSERVED]: 2, [AGENT_STAGES.ACTED]: 0.6, [AGENT_STAGES.VERIFIED]: 2 };
const FURTHEST_STAGE_BY_STATUS = { [CARD_STATUSES.PROPOSED]: AGENT_STAGES.REASONED, [CARD_STATUSES.APPLIED]: AGENT_STAGES.ACTED };

// Follows one decision of the zero-touch agents around the loop. Guided, the agents decide one thing at a time
// and wait for the student before acting; running freely, the page shows the latest decision
export class AgentCycleFollower {
  constructor({ agents, getNow }) {
    this.agents = agents;
    this.getNow = getNow;
    this.card = null;
    this.previousCardId = 0;
    this.toldStage = null;
  }

  furthestStage() {
    return FURTHEST_STAGE_BY_STATUS[this.card.status] ?? AGENT_STAGES.VERIFIED;
  }

  catchUp({ isGuided }) {
    if (isGuided) {
      return;
    }
    this.card = this.agents.latestDecision();
    this.toldStage = this.card ? this.furthestStage() : null;
  }

  // The loop never ends: after verifying, the agents go back to observing
  nextStage() {
    return this.card ? stageAfter(STAGE_ORDER, this.toldStage) ?? AGENT_STAGES.OBSERVED : AGENT_STAGES.OBSERVED;
  }

  begin(stage) {
    this.agents.setHoldingDecisions(true);
    if (stage === AGENT_STAGES.OBSERVED) {
      this.previousCardId = this.card?.id ?? this.previousCardId;
      this.card = null;
      this.toldStage = null;
      this.agents.requestDecision();
    }
    if (stage === AGENT_STAGES.ACTED) {
      this.agents.applyHeldDecision();
    }
  }

  // Back to running freely: the agents act on their own again
  release() {
    this.agents.setHoldingDecisions(false);
  }

  hasReached(stage) {
    if (!this.card) {
      const latest = this.agents.latestDecision();
      if (!latest || latest.id <= this.previousCardId) {
        return false;
      }
      this.card = latest;
    }
    if (stage === AGENT_STAGES.ACTED && this.card.status === CARD_STATUSES.APPLIED) {
      return this.getNow() - this.card.appliedAt >= WATCH_ACTION_SECONDS;
    }
    return isStageAtLeast(STAGE_ORDER, this.furthestStage(), stage);
  }

  markTold(stage) {
    this.toldStage = stage;
  }

  playbackSpeed(stage) {
    return PLAYBACK_SPEED_BY_STAGE[stage] ?? 1;
  }

  isStuck(stage, elapsedSeconds) {
    return elapsedSeconds > (stage === AGENT_STAGES.OBSERVED ? QUIET_NETWORK_SECONDS : LONGEST_VERIFICATION_SECONDS);
  }

  describe() {
    return {
      kind: JOURNEY_KINDS.AGENTS,
      card: this.card ? { ...this.card } : null,
      verificationProgress: this.card ? this.agents.verificationProgress(this.card.id) : 0,
      toldStage: this.toldStage,
      nextStage: this.nextStage()
    };
  }
}
