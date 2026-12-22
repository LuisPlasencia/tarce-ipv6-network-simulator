// The journey of a payment, in the order in which it happens. The balances change as soon as the block is
// sealed; the confirmations come afterwards and only make it harder to undo
export const PAYMENT_STAGES = {
  SIGNED: 'signed',
  HANDED_OVER: 'handed-over',
  MEMPOOLS: 'mempools',
  PICKED: 'picked',
  SEALED: 'sealed',
  PAID: 'paid',
  CONFIRMED: 'confirmed'
};
export const PAYMENT_STAGE_ORDER = Object.values(PAYMENT_STAGES);

export function isPaymentRefused(journey) {
  return journey.httpStatus >= 400 || (journey.reachedPeerCount === 0 && Object.keys(journey.refusals).length > 0);
}

export function hasLostToTwin(journey) {
  return Boolean(journey.twin?.inclusion.block && !journey.inclusion.block);
}

// With a double spend the network stays split: every peer holds one of the two payments, not both
export function hasReachedEveryPeer(journey) {
  return journey.reachedPeerCount + (journey.twin?.reachedPeerCount || 0) >= journey.onlinePeerCount;
}

function hasReachedStage(journey, stage) {
  const block = journey.inclusion.block;
  if (block) return stage !== PAYMENT_STAGES.CONFIRMED || block.confirmations >= journey.settledConfirmations;
  switch (stage) {
    case PAYMENT_STAGES.SIGNED: return true;
    case PAYMENT_STAGES.HANDED_OVER: return journey.path === 'peer' || Boolean(journey.httpStatus);
    case PAYMENT_STAGES.MEMPOOLS: return hasReachedEveryPeer(journey);
    case PAYMENT_STAGES.PICKED: return hasReachedEveryPeer(journey) && journey.isInObservedCandidate;
    default: return false;
  }
}

// A refused payment stops where it was refused; one that lost against its twin, when the other was sealed;
// and without miners nothing leaves the mempools
export function lastPossibleStage(journey) {
  if (isPaymentRefused(journey)) return PAYMENT_STAGES.HANDED_OVER;
  if (hasLostToTwin(journey)) return PAYMENT_STAGES.SEALED;
  return journey.hasMining ? PAYMENT_STAGES.CONFIRMED : PAYMENT_STAGES.MEMPOOLS;
}

export function furthestStageReached(journey) {
  const lastStage = lastPossibleStage(journey);
  if (isPaymentRefused(journey) || hasLostToTwin(journey)) return lastStage;
  let furthest = PAYMENT_STAGES.SIGNED;
  for (const stage of PAYMENT_STAGE_ORDER) {
    if (hasReachedStage(journey, stage)) furthest = stage;
    if (stage === lastStage) break;
  }
  return furthest;
}

export function stageAfter(stage) {
  return PAYMENT_STAGE_ORDER[PAYMENT_STAGE_ORDER.indexOf(stage) + 1] ?? null;
}

export function isStageAtLeast(stage, minimumStage) {
  return PAYMENT_STAGE_ORDER.indexOf(stage) >= PAYMENT_STAGE_ORDER.indexOf(minimumStage);
}
