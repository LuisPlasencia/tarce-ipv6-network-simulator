import { EventQueue } from '../../simulation/eventQueue.js';
import { SeededRandom } from '../../shared/seededRandom.js';
import { createDefaultLabSettings } from '../catalog/labSettings.js';
import { DEPLOYMENT_ORIGINS, POD_STATES, createDefaultImageParameters } from '../catalog/microserviceCatalog.js';
import { MAXIMUM_DECLARED_REPLICAS } from '../orchestration/manifestCodec.js';
import { LabNetworkModel } from './labNetworkModel.js';
import { PathPlanner, ROUTING_ALGORITHMS } from './pathPlanner.js';
import { computeTrafficState } from './trafficModel.js';
import { ControlPlane } from './controlPlane.js';
import { CloudCluster } from './cloudCluster.js';
import { ZeroTouchAgents } from './zeroTouchAgents.js';
import { OrchestrationRuleEngine } from './orchestrationRuleEngine.js';
import { sampleTracerPackets } from './tracerSampler.js';
import { DeploymentFollower } from './deploymentFollower.js';
import { AgentCycleFollower } from './agentCycleFollower.js';
import { tr } from '../../i18n/language.js';

const FLUID_STEP_SECONDS = 0.1;
const SNAPSHOT_INTERVAL_SECONDS = 0.5;
const AGENT_INTERVAL_SECONDS = 2;
const TELEMETRY_INTERVAL_SECONDS = 2;
const EVENT_TYPES = { FLUID_STEP: 'fluid-step', SNAPSHOT: 'snapshot', AGENT_CYCLE: 'agent-cycle', TELEMETRY: 'telemetry', CALLBACK: 'callback' };
const DECLARED_DEPLOYMENTS_DELAY_SECONDS = 1.5;
const SLICING_SETTING_KEYS = new Set(['slicingMode', 'sliceSharePercent', 'slicePlan']);

// Discrete-event simulation of the lab: periodic fluid steps for the data plane plus timed control-plane, orchestration
// and agent events, all in simulated seconds
export class LabEngine {
  constructor({ topologyDefinition, settings }) {
    this.settings = { ...createDefaultLabSettings(), ...structuredClone(settings || {}) };
    this.random = new SeededRandom(this.settings.seed);
    this.networkModel = new LabNetworkModel(structuredClone(topologyDefinition));
    this.pathPlanner = new PathPlanner(this.networkModel);
    this.eventQueue = new EventQueue();
    this.currentTime = 0;
    this.settingsVersion = 0;
    this.telemetryRound = 0;
    this.trafficState = null;
    this.pendingSnapshot = null;
    this.userTransmissions = [];

    const getNow = () => this.currentTime;
    const scheduler = { after: (delaySeconds, callback) => this.eventQueue.push(this.currentTime + delaySeconds, { type: EVENT_TYPES.CALLBACK, callback }) };
    this.scheduler = scheduler;
    this.controlPlane = new ControlPlane({ networkModel: this.networkModel, scheduler, getNow });
    this.cluster = new CloudCluster({ networkModel: this.networkModel, scheduler, controlPlane: this.controlPlane, random: this.random, getNow });
    this.agents = new ZeroTouchAgents({
      networkModel: this.networkModel,
      cluster: this.cluster,
      controlPlane: this.controlPlane,
      random: this.random,
      getNow,
      applySettingsChanges: (changes) => this.updateSettings(changes)
    });
    this.ruleEngine = new OrchestrationRuleEngine({ cluster: this.cluster, networkModel: this.networkModel, getNow });

    const capabilities = this.settings.capabilities;
    this.deploymentFollower = capabilities.cluster && !capabilities.agents ? new DeploymentFollower({ cluster: this.cluster, networkModel: this.networkModel, getNow, computeTrafficWithout: (podId) => this.computeTrafficWith(this.cluster.withoutPod(podId)) }) : null;
    // The guided journey of the level: the agents' loop where there are agents, a deployment where there is a cluster
    this.journeyFollower = capabilities.agents ? new AgentCycleFollower({ agents: this.agents, getNow }) : this.deploymentFollower;
    this.controlPlane.setEnabled(capabilities.controlPlane && Boolean(this.networkModel.cloudNode));
    this.controlPlane.bootstrap(this.settings);
    if (capabilities.cluster && this.networkModel.cloudNode) {
      this.cluster.bootstrap([capabilities.agents ? 'agents' : null, capabilities.orchestrationRules ? 'rules' : null].filter(Boolean));
      this.scheduler.after(DECLARED_DEPLOYMENTS_DELAY_SECONDS, () =>
        this.cluster.replaceDeploymentsByOrigin(DEPLOYMENT_ORIGINS.DECLARED, this.settings.declaredDeployments)
      );
    }
    this.ruleEngine.setRules(capabilities.orchestrationRules ? this.settings.orchestrationRules : []);
    this.eventQueue.push(0, { type: EVENT_TYPES.FLUID_STEP });
    this.eventQueue.push(SNAPSHOT_INTERVAL_SECONDS, { type: EVENT_TYPES.SNAPSHOT });
    this.eventQueue.push(AGENT_INTERVAL_SECONDS, { type: EVENT_TYPES.AGENT_CYCLE });
    this.eventQueue.push(TELEMETRY_INTERVAL_SECONDS, { type: EVENT_TYPES.TELEMETRY });
  }

  advanceTo(targetTime) {
    while (!this.eventQueue.isEmpty() && this.eventQueue.peekTime() <= targetTime) {
      const event = this.eventQueue.pop();
      this.currentTime = event.time;
      this.handleEvent(event);
    }
    this.currentTime = targetTime;
  }

  handleEvent(event) {
    switch (event.type) {
      case EVENT_TYPES.FLUID_STEP:
        this.runFluidStep();
        this.eventQueue.push(this.currentTime + FLUID_STEP_SECONDS, { type: EVENT_TYPES.FLUID_STEP });
        break;
      case EVENT_TYPES.SNAPSHOT:
        this.pendingSnapshot = this.buildSnapshot();
        this.eventQueue.push(this.currentTime + SNAPSHOT_INTERVAL_SECONDS, { type: EVENT_TYPES.SNAPSHOT });
        break;
      case EVENT_TYPES.AGENT_CYCLE:
        if (this.trafficState && this.settings.capabilities.agents) {
          this.agents.evaluate(this.trafficState, this.settings);
        }
        if (this.trafficState && this.settings.capabilities.orchestrationRules) {
          this.ruleEngine.evaluate(this.trafficState);
        }
        this.eventQueue.push(this.currentTime + AGENT_INTERVAL_SECONDS, { type: EVENT_TYPES.AGENT_CYCLE });
        break;
      case EVENT_TYPES.TELEMETRY:
        this.telemetryRound += 1;
        this.controlPlane.sendTelemetryRound(this.telemetryRound);
        this.cluster.checkFailures(this.settings.containerFailuresEnabled, (pod) => this.agents.noteCrash(pod));
        this.eventQueue.push(this.currentTime + TELEMETRY_INTERVAL_SECONDS, { type: EVENT_TYPES.TELEMETRY });
        break;
      case EVENT_TYPES.CALLBACK:
        event.callback();
        break;
    }
  }

  computeTrafficWith(cluster) {
    return computeTrafficState({
      networkModel: this.networkModel,
      pathPlanner: this.pathPlanner,
      settings: this.settings,
      cluster
    });
  }

  computeCurrentTrafficState() {
    this.trafficState = this.computeTrafficWith(this.cluster);
  }

  runFluidStep() {
    this.computeCurrentTrafficState();
    const deliveredMegabits = this.trafficState.flows.reduce((total, flow) => total + flow.throughputMbps, 0) * FLUID_STEP_SECONDS;
    this.agents.refreshMetrics(this.trafficState);
    this.controlPlane.recordUserBytes((deliveredMegabits * 1e6) / 8);
    this.userTransmissions.push(...sampleTracerPackets(this.trafficState.flows, this.random));
  }

  // Changes from the user or from an agent; the controller pushes the matching policy to the routers
  updateSettings(changes) {
    const previousFlexAlgo = this.settings.flexAlgoEnabled;
    this.settings = { ...this.settings, ...structuredClone(changes) };
    this.settingsVersion += 1;
    if (Object.keys(changes).some((key) => SLICING_SETTING_KEYS.has(key))) {
      this.controlPlane.pushSlicingPolicy(this.settings, tr('cambio de política', 'policy change'));
    }
    if ('flexAlgoEnabled' in changes && changes.flexAlgoEnabled !== previousFlexAlgo) {
      this.pathPlanner.invalidate();
      this.controlPlane.pushSegmentRoutingPolicy(this.settings.flexAlgoEnabled, this.settings);
    }
    if ('declaredDeployments' in changes && this.cluster.isEnabled) {
      this.cluster.replaceDeploymentsByOrigin(DEPLOYMENT_ORIGINS.DECLARED, this.settings.declaredDeployments);
    }
    if ('orchestrationRules' in changes && this.settings.capabilities.orchestrationRules) {
      this.ruleEngine.setRules(this.settings.orchestrationRules);
    }
  }

  // Declares one more replica of an image on a router and follows its pod; a followed replica that did not fit
  // anywhere moves instead of piling up. Returns false at the replica limit
  launchDeployment({ imageId, nodeId }) {
    const declaredDeployments = this.withdrawBlockedReplica(structuredClone(this.settings.declaredDeployments));
    let deployment = declaredDeployments.find((candidate) => candidate.imageId === imageId && candidate.nodeId === nodeId);
    if (deployment && deployment.replicas >= MAXIMUM_DECLARED_REPLICAS) {
      return false;
    }
    if (deployment) {
      deployment.replicas += 1;
    } else {
      deployment = { name: this.suggestDeploymentName(imageId, nodeId), imageId, nodeId, replicas: 1, parameters: createDefaultImageParameters(imageId) };
      declaredDeployments.push(deployment);
    }
    this.updateSettings({ declaredDeployments });
    this.deploymentFollower.follow(this.cluster.getDeploymentPods(deployment.name).at(-1));
    return true;
  }

  withdrawBlockedReplica(declaredDeployments) {
    if (!this.deploymentFollower.isBlocked()) {
      return declaredDeployments;
    }
    const blockedName = this.deploymentFollower.pod.deploymentName;
    return declaredDeployments
      .map((deployment) => (deployment.name === blockedName ? { ...deployment, replicas: deployment.replicas - 1 } : deployment))
      .filter((deployment) => deployment.replicas > 0);
  }

  suggestDeploymentName(imageId, nodeId) {
    const takenNames = new Set([...this.cluster.getDeployments(), ...this.settings.declaredDeployments].map((deployment) => deployment.name));
    const baseName = `${imageId}-${nodeId.toLowerCase()}`;
    let name = baseName;
    for (let suffix = 2; takenNames.has(name); suffix++) {
      name = `${baseName}-${suffix}`;
    }
    return name;
  }

  crashContainer(podId) {
    const pod = this.cluster.getPods().find((candidate) => candidate.id === podId);
    if (pod && pod.state === POD_STATES.RUNNING) {
      this.cluster.crashPod(pod);
      this.journeyFollower.catchUp({ isGuided: true });
    }
  }

  setDemand(accessId, trafficTypeId, demandMbps) {
    const access = this.networkModel.getNode(accessId);
    if (access) {
      access.demandMbpsByType[trafficTypeId] = demandMbps;
    }
  }

  setLinkState(linkId, isUp) {
    const link = this.networkModel.getLink(linkId);
    if (!link || this.networkModel.isLinkUp(linkId) === isUp) {
      return;
    }
    this.networkModel.setLinkUp(linkId, isUp);
    this.pathPlanner.invalidate();
    this.controlPlane.notifyLinkState(link, isUp);
  }

  drainTransmissions() {
    const transmissions = [...this.userTransmissions, ...this.controlPlane.drainTransmissions()];
    this.userTransmissions = [];
    return transmissions;
  }

  // Lets a paused lab show the effect of a change without advancing the simulated time
  refreshSnapshot() {
    this.computeCurrentTrafficState();
    this.pendingSnapshot = this.buildSnapshot();
  }

  takeSnapshot() {
    const snapshot = this.pendingSnapshot;
    this.pendingSnapshot = null;
    return snapshot;
  }

  buildSnapshot() {
    const trafficState = this.trafficState;
    return {
      time: this.currentTime,
      settings: structuredClone(this.settings),
      settingsVersion: this.settingsVersion,
      slices: trafficState ? trafficState.slices : {},
      links: trafficState
        ? Object.fromEntries(
            Object.entries(trafficState.linkResults).map(([linkId, result]) => [
              linkId,
              {
                isUp: result.isUp,
                utilization: result.utilization,
                carriedMbps: result.carriedMbps,
                capacityMbps: result.capacityMbps,
                discipline: result.discipline,
                bySlice: result.bySlice,
                occupancyBySlice: result.occupancyBySlice
              }
            ])
          )
        : {},
      accesses: trafficState ? trafficState.accessResults : {},
      flows: trafficState
        ? trafficState.flows.map((flow) => ({
            id: flow.id,
            accessId: flow.accessId,
            trafficTypeId: flow.trafficTypeId,
            sliceId: flow.sliceId,
            algorithmId: flow.algorithmId,
            algorithmLabel: ROUTING_ALGORITHMS[flow.algorithmId].label,
            demandMbps: flow.demandMbps,
            throughputMbps: flow.throughputMbps,
            latencyMs: flow.latencyMs,
            lossPercent: flow.lossRatio * 100,
            meetsServiceLevel: flow.meetsServiceLevel,
            nodeIds: flow.path ? flow.path.nodeIds : [],
            linkIds: flow.path ? flow.path.links.map((link) => link.id) : [],
            hopLatenciesMs: flow.hopLatenciesMs || [],
            appRouterId: flow.appRouterId || null
          }))
        : [],
      cluster: this.cluster.getSnapshot(),
      control: this.controlPlane.getSnapshot(),
      agents: this.agents.getSnapshot(),
      rules: this.ruleEngine.getSnapshot(),
      journey: this.journeyFollower && trafficState ? this.journeyFollower.describe(trafficState) : null
    };
  }
}
