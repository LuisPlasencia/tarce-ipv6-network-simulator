// The stages of the two guided journeys of the lab, in the order in which they are told
export const JOURNEY_KINDS = { DEPLOYMENT: 'deployment', AGENTS: 'agents' };

export const DEPLOYMENT_STAGES = {
  REQUESTED: 'requested',
  SCHEDULED: 'scheduled',
  PULLED: 'pulled',
  STARTED: 'started',
  READY: 'ready',
  SERVING: 'serving'
};

export const AGENT_STAGES = { OBSERVED: 'observed', REASONED: 'reasoned', ACTED: 'acted', VERIFIED: 'verified' };

export const STAGE_ORDER_BY_KIND = {
  [JOURNEY_KINDS.DEPLOYMENT]: Object.values(DEPLOYMENT_STAGES),
  [JOURNEY_KINDS.AGENTS]: Object.values(AGENT_STAGES)
};

export function isStageAtLeast(stageOrder, stage, minimumStage) {
  return stageOrder.indexOf(stage) >= stageOrder.indexOf(minimumStage);
}

export function stageAfter(stageOrder, stage) {
  return stageOrder[stageOrder.indexOf(stage) + 1] ?? null;
}
