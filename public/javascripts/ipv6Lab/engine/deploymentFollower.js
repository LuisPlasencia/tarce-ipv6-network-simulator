import { MICROSERVICES, POD_STATES } from '../catalog/microserviceCatalog.js';
import { DEPLOYMENT_STAGES, JOURNEY_KINDS, STAGE_ORDER_BY_KIND, isStageAtLeast, stageAfter } from './journeyStages.js';
import { measureDeploymentImpact } from './deploymentImpact.js';

const STAGE_ORDER = STAGE_ORDER_BY_KIND[JOURNEY_KINDS.DEPLOYMENT];
// Half of the start-up is the process starting; the rest, the readiness probe that lets traffic in
const PROCESS_SHARE_OF_STARTUP = 0.5;
const SERVING_AFTER_SECONDS = 1;
const PENDING_IS_STUCK_AFTER_SECONDS = 1;
const LONGEST_STAGE_SECONDS = 30;
const PLAYBACK_SPEED_BY_STAGE = { [DEPLOYMENT_STAGES.SCHEDULED]: 0.4, [DEPLOYMENT_STAGES.SERVING]: 0.7 };
const LEFT_STATES = new Set([POD_STATES.TERMINATING]);

// Follows the pod of the latest deployment launched from the stage, from the request to serving traffic.
// The told stage can lag behind what has happened, so that "Next stage" skips none
export class DeploymentFollower {
  constructor({ cluster, networkModel, getNow, computeTrafficWithout }) {
    this.cluster = cluster;
    this.networkModel = networkModel;
    this.getNow = getNow;
    this.computeTrafficWithout = computeTrafficWithout;
    this.pod = null;
    this.toldStage = null;
  }

  follow(pod) {
    this.pod = pod;
    this.toldStage = DEPLOYMENT_STAGES.REQUESTED;
  }

  measureImpact(trafficState) {
    return measureDeploymentImpact({ imageId: this.pod.imageId, nodeId: this.pod.nodeId, trafficState, networkModel: this.networkModel });
  }

  // A rollout replaces the pod with another one of the same deployment; a deleted deployment ends the journey
  followReplacement() {
    if (this.pod && LEFT_STATES.has(this.pod.state)) {
      this.pod = this.cluster.getDeploymentPods(this.pod.deploymentName).at(-1) ?? null;
      this.toldStage = this.pod ? DEPLOYMENT_STAGES.REQUESTED : null;
    }
  }

  furthestStage() {
    const { state, stateSince, stateDurationSeconds } = this.pod;
    const secondsInState = this.getNow() - stateSince;
    switch (state) {
      case POD_STATES.PENDING:
        return DEPLOYMENT_STAGES.REQUESTED;
      case POD_STATES.PULLING:
        return DEPLOYMENT_STAGES.SCHEDULED;
      case POD_STATES.STARTING:
        return secondsInState >= stateDurationSeconds * PROCESS_SHARE_OF_STARTUP ? DEPLOYMENT_STAGES.STARTED : DEPLOYMENT_STAGES.PULLED;
      case POD_STATES.RUNNING:
        return secondsInState >= SERVING_AFTER_SECONDS ? DEPLOYMENT_STAGES.SERVING : DEPLOYMENT_STAGES.READY;
      default:
        return DEPLOYMENT_STAGES.PULLED;
    }
  }

  // Running freely the page shows the stages as they happen; a crash always takes the journey back
  catchUp({ isGuided }) {
    this.followReplacement();
    if (!this.pod) {
      return;
    }
    const furthestStage = this.furthestStage();
    if (!isGuided || !isStageAtLeast(STAGE_ORDER, furthestStage, this.toldStage)) {
      this.toldStage = furthestStage;
    }
  }

  nextStage() {
    return this.pod ? stageAfter(STAGE_ORDER, this.toldStage) : null;
  }

  begin() {}

  release() {}

  hasReached(stage) {
    return Boolean(this.pod) && isStageAtLeast(STAGE_ORDER, this.furthestStage(), stage);
  }

  markTold(stage) {
    this.toldStage = stage;
  }

  playbackSpeed(stage) {
    return PLAYBACK_SPEED_BY_STAGE[stage] ?? (this.pod?.state === POD_STATES.CRASHED ? 2 : 1);
  }

  isBlocked() {
    return Boolean(this.pod) && this.pod.state === POD_STATES.PENDING && this.pod.hasReportedPending;
  }

  isStuck(stage, elapsedSeconds) {
    return !this.pod || (this.isBlocked() && elapsedSeconds >= PENDING_IS_STUCK_AFTER_SECONDS) || elapsedSeconds > LONGEST_STAGE_SECONDS;
  }

  describeResources() {
    const router = this.networkModel.getNode(this.pod.nodeId);
    const usage = this.cluster.getUsage(this.pod.nodeId);
    return {
      requestedCpu: this.pod.cpuMillicores,
      requestedMemory: this.pod.memoryMiB,
      freeCpu: router.cpuMillicores - usage.cpuMillicores,
      freeMemory: router.memoryMiB - usage.memoryMiB
    };
  }

  describe(trafficState) {
    if (!this.pod) {
      return { kind: JOURNEY_KINDS.DEPLOYMENT, podId: null, toldStage: null, nextStage: null };
    }
    const { id, imageId, nodeId, deploymentName, state, stateSince, stateDurationSeconds, restartCount, isImageCached } = this.pod;
    return {
      kind: JOURNEY_KINDS.DEPLOYMENT,
      podId: id,
      imageId,
      imageSizeMB: MICROSERVICES[imageId].imageSizeMB,
      nodeId,
      nodeLabel: this.networkModel.getNode(nodeId).label,
      deploymentName,
      replicaCount: this.cluster.getDeploymentPods(deploymentName).length,
      state,
      stateProgress: stateDurationSeconds > 0 ? Math.min(1, (this.getNow() - stateSince) / stateDurationSeconds) : 1,
      restartCount,
      isImageCached,
      isBlocked: this.isBlocked(),
      resources: this.describeResources(),
      toldStage: this.toldStage,
      nextStage: this.nextStage(),
      impact: { without: this.measureImpact(this.computeTrafficWithout(id)), now: this.measureImpact(trafficState) }
    };
  }
}
