import {
  MICROSERVICES,
  CLOUD_PODS,
  POD_STATES,
  IMAGE_PULL_BANDWIDTH_MBPS,
  DEPLOYMENT_ORIGINS,
  createDefaultImageParameters
} from '../catalog/microserviceCatalog.js';
import { DEPLOYMENT_STAGES } from './journeyStages.js';
import { tr } from '../../i18n/language.js';

const SCHEDULING_SECONDS = 0.4;
const TERMINATION_SECONDS = 1;
const CRASH_RESTART_SECONDS = 4;
const CRASH_PROBABILITY_PER_CHECK = 0.03;
const RECENT_EVENT_LIMIT = 24;
const ACTIVE_STATES = new Set([POD_STATES.PENDING, POD_STATES.PULLING, POD_STATES.STARTING, POD_STATES.RUNNING, POD_STATES.CRASHED]);
const RESOURCE_STATES = new Set([POD_STATES.PULLING, POD_STATES.STARTING, POD_STATES.RUNNING, POD_STATES.CRASHED]);

function describeSpecChange(previous, next) {
  return (
    previous.cpuMillicores !== next.cpuMillicores ||
    previous.memoryMiB !== next.memoryMiB ||
    JSON.stringify(previous.parameters) !== JSON.stringify(next.parameters)
  );
}

// Minimal Kubernetes model: routers are worker nodes with CPU and memory; pods go Pending → Pulling → Starting → Running
// Deployments declare how many replicas of an image should run on a node; the cluster creates or removes pods until
// reality matches (reconciliation). A pod that does not fit stays Pending until resources free up.
export class CloudCluster {
  constructor({ networkModel, scheduler, controlPlane, random, getNow }) {
    this.networkModel = networkModel;
    this.scheduler = scheduler;
    this.controlPlane = controlPlane;
    this.random = random;
    this.getNow = getNow;
    this.podsById = new Map();
    this.deploymentsByName = new Map();
    this.recentEvents = [];
    this.nextEventId = 1;
    this.cachedImageKeys = new Set();
    this.nextPodNumber = 1;
    this.isEnabled = false;
    this.enabledCloudFeatures = new Set();
  }

  // cloudFeatures lists optional management pods to show in the cloud ('agents', 'rules')
  bootstrap(cloudFeatures = []) {
    this.isEnabled = true;
    this.enabledCloudFeatures = new Set(cloudFeatures);
    this.networkModel.routers.forEach((router, routerIndex) => {
      this.scheduler.after(1 + routerIndex * 0.2, () =>
        this.applyDeployment({
          name: `telemetry-${router.id.toLowerCase()}`,
          imageId: 'telemetry',
          nodeId: router.id,
          replicas: 1,
          origin: DEPLOYMENT_ORIGINS.SYSTEM,
          reason: tr('DaemonSet de telemetría', 'Telemetry DaemonSet')
        })
      );
    });
  }

  // Events about a pod say which stage of its deployment they belong to
  addEvent(text, kind = 'info', { pod = null, stage = null } = {}) {
    this.recentEvents.push({ id: this.nextEventId++, time: this.getNow(), text, kind, podId: pod ? pod.id : null, isSystem: pod?.origin === DEPLOYMENT_ORIGINS.SYSTEM, stage });
    if (this.recentEvents.length > RECENT_EVENT_LIMIT) {
      this.recentEvents.shift();
    }
  }

  getActivePods(nodeId) {
    return [...this.podsById.values()].filter((pod) => pod.nodeId === nodeId && ACTIVE_STATES.has(pod.state));
  }

  findActivePod(imageId, nodeId) {
    return this.getActivePods(nodeId).find((pod) => pod.imageId === imageId) || null;
  }

  isRunning(imageId, nodeId) {
    return Boolean(this.getRunningService(imageId, nodeId));
  }

  // What the data plane gets from an image on a node: running replicas, their total capacity and their parameters
  getRunningService(imageId, nodeId, excludedPodId = null) {
    const runningPods = this.getActivePods(nodeId).filter((pod) => pod.imageId === imageId && pod.state === POD_STATES.RUNNING && pod.id !== excludedPodId);
    if (runningPods.length === 0) {
      return null;
    }
    return {
      runningReplicas: runningPods.length,
      capacityMbps: runningPods.length * MICROSERVICES[imageId].capacityMbpsPerReplica,
      parameters: { ...createDefaultImageParameters(imageId), ...runningPods[0].parameters }
    };
  }

  // The same services as if one pod did not exist, to find out what that pod is worth
  withoutPod(podId) {
    return { getRunningService: (imageId, nodeId) => this.getRunningService(imageId, nodeId, podId) };
  }

  // Only pods that already hold their node's resources count; pending pods are still waiting for room
  getUsage(nodeId) {
    return this.getActivePods(nodeId)
      .filter((pod) => RESOURCE_STATES.has(pod.state))
      .reduce(
        (usage, pod) => ({ cpuMillicores: usage.cpuMillicores + pod.cpuMillicores, memoryMiB: usage.memoryMiB + pod.memoryMiB }),
        { cpuMillicores: 0, memoryMiB: 0 }
      );
  }

  setState(pod, state, durationSeconds = 0) {
    pod.state = state;
    pod.stateSince = this.getNow();
    pod.stateDurationSeconds = durationSeconds;
  }

  sendKubernetes(nodeId, fromRole, toRole, direction, message, detail, payloadBytes) {
    this.controlPlane.send({ protocolId: 'kubernetes', fromRole, toRole, nodeId, direction, message, detail, payloadBytes });
  }

  normalizeSpec(spec) {
    const image = MICROSERVICES[spec.imageId];
    return {
      name: spec.name,
      imageId: spec.imageId,
      nodeId: spec.nodeId,
      replicas: Math.max(0, Math.round(spec.replicas ?? 1)),
      cpuMillicores: spec.cpuMillicores ?? image.cpuMillicores,
      memoryMiB: spec.memoryMiB ?? image.memoryMiB,
      parameters: { ...createDefaultImageParameters(spec.imageId), ...(spec.parameters || {}) },
      origin: spec.origin || DEPLOYMENT_ORIGINS.DECLARED,
      reason: spec.reason || ''
    };
  }

  // Creates or updates a deployment; changed resources or parameters replace its pods (as a rollout would)
  applyDeployment(spec) {
    const deployment = this.normalizeSpec(spec);
    const node = this.networkModel.getNode(deployment.nodeId);
    if (!node || !MICROSERVICES[deployment.imageId]) {
      this.addEvent(tr(`No se puede desplegar ${deployment.name}: el nodo o la imagen no existen.`, `${deployment.name} cannot be deployed: the node or the image does not exist.`), 'error');
      return null;
    }
    const previous = this.deploymentsByName.get(deployment.name);
    this.deploymentsByName.set(deployment.name, deployment);
    const image = MICROSERVICES[deployment.imageId];
    if (!previous) {
      this.sendKubernetes(deployment.nodeId, 'orchestrator', 'router', 'down', 'POST Deployment', tr(`${deployment.name}: ${deployment.replicas} × ${image.label} en ${node.label}`, `${deployment.name}: ${deployment.replicas} × ${image.label} on ${node.label}`), 900);
    } else if (previous.nodeId !== deployment.nodeId || previous.imageId !== deployment.imageId || describeSpecChange(previous, deployment)) {
      this.sendKubernetes(deployment.nodeId, 'orchestrator', 'router', 'down', 'PATCH Deployment', tr(`${deployment.name}: nueva configuración, se sustituyen las réplicas`, `${deployment.name}: new configuration, the replicas are replaced`), 700);
      for (const pod of this.getDeploymentPods(deployment.name)) {
        this.terminatePod(pod, tr('nueva configuración', 'new configuration'));
      }
    } else if (previous.replicas !== deployment.replicas) {
      this.sendKubernetes(deployment.nodeId, 'orchestrator', 'router', 'down', 'PATCH Deployment', tr(`${deployment.name}: ${previous.replicas} → ${deployment.replicas} réplicas`, `${deployment.name}: ${previous.replicas} → ${deployment.replicas} replicas`), 300);
    }
    this.reconcile(deployment);
    return deployment;
  }

  deleteDeployment(name, reason) {
    const deployment = this.deploymentsByName.get(name);
    if (!deployment) {
      return;
    }
    this.deploymentsByName.delete(name);
    this.sendKubernetes(deployment.nodeId, 'orchestrator', 'router', 'down', 'DELETE Deployment', `${name} · ${reason}`, 300);
    for (const pod of this.getDeploymentPods(name)) {
      this.terminatePod(pod, reason);
    }
  }

  // Declarative update: the deployments of one origin become exactly the given list
  replaceDeploymentsByOrigin(origin, specs) {
    const wantedNames = new Set(specs.map((spec) => spec.name));
    for (const deployment of [...this.deploymentsByName.values()]) {
      if (deployment.origin === origin && !wantedNames.has(deployment.name)) {
        this.deleteDeployment(deployment.name, tr('ya no está declarado', 'no longer declared'));
      }
    }
    for (const spec of specs) {
      this.applyDeployment({ ...spec, origin });
    }
  }

  // Kept for the agents: one replica of an image on a node
  deploy(imageId, nodeId, reason) {
    return this.applyDeployment({
      name: `${imageId}-${nodeId.toLowerCase()}`,
      imageId,
      nodeId,
      replicas: 1,
      origin: DEPLOYMENT_ORIGINS.AGENT,
      reason
    });
  }

  getDeploymentPods(name) {
    return [...this.podsById.values()].filter((pod) => pod.deploymentName === name && ACTIVE_STATES.has(pod.state));
  }

  reconcile(deployment) {
    const pods = this.getDeploymentPods(deployment.name);
    for (let missing = deployment.replicas - pods.length; missing > 0; missing--) {
      this.createPod(deployment);
    }
    // Scale-in removes the newest replicas first
    for (const pod of pods.slice(deployment.replicas).reverse()) {
      this.terminatePod(pod, tr('menos réplicas', 'fewer replicas'));
    }
  }

  createPod(deployment) {
    const pod = {
      id: `${deployment.name}-${this.nextPodNumber++}`,
      deploymentName: deployment.name,
      imageId: deployment.imageId,
      nodeId: deployment.nodeId,
      cpuMillicores: deployment.cpuMillicores,
      memoryMiB: deployment.memoryMiB,
      parameters: { ...deployment.parameters },
      reason: deployment.reason,
      origin: deployment.origin,
      state: POD_STATES.PENDING,
      stateSince: this.getNow(),
      stateDurationSeconds: 0,
      hasReportedPending: false,
      isAwaitingScheduler: true,
      isImageCached: false,
      restartCount: 0
    };
    this.podsById.set(pod.id, pod);
    this.addEvent(tr(`El orquestador acepta ${deployment.name} y crea el pod ${pod.id}.`, `The orchestrator accepts ${deployment.name} and creates the pod ${pod.id}.`), 'info', { pod, stage: DEPLOYMENT_STAGES.REQUESTED });
    this.scheduler.after(SCHEDULING_SECONDS, () => {
      pod.isAwaitingScheduler = false;
      this.trySchedule(pod);
    });
    return pod;
  }

  // A pending pod starts pulling its image as soon as its node has room for its CPU and memory requests
  trySchedule(pod) {
    if (pod.state !== POD_STATES.PENDING || pod.isAwaitingScheduler) {
      return false;
    }
    const router = this.networkModel.getNode(pod.nodeId);
    const image = MICROSERVICES[pod.imageId];
    const usage = this.getUsage(pod.nodeId);
    if (usage.cpuMillicores + pod.cpuMillicores > router.cpuMillicores || usage.memoryMiB + pod.memoryMiB > router.memoryMiB) {
      if (!pod.hasReportedPending) {
        pod.hasReportedPending = true;
        this.addEvent(tr(`${image.label} (${pod.id}) no cabe en ${router.label}: CPU o memoria insuficientes (queda Pendiente).`, `${image.label} (${pod.id}) does not fit on ${router.label}: not enough CPU or memory (it stays Pending).`), 'warning', { pod, stage: DEPLOYMENT_STAGES.SCHEDULED });
      }
      return false;
    }
    // A node keeps the images it has pulled, so another replica of the same image starts without downloading it
    const imageKey = `${pod.imageId}@${pod.nodeId}`;
    if (this.cachedImageKeys.has(imageKey)) {
      pod.isImageCached = true;
      this.addEvent(tr(`${router.label} ya guarda la imagen ${image.image}: ${pod.id} no la descarga otra vez.`, `${router.label} already keeps the image ${image.image}: ${pod.id} does not pull it again.`), 'info', { pod, stage: DEPLOYMENT_STAGES.PULLED });
      this.startContainer(pod);
      return true;
    }
    const pullSeconds = (image.imageSizeMB * 8) / IMAGE_PULL_BANDWIDTH_MBPS;
    this.setState(pod, POD_STATES.PULLING, pullSeconds);
    this.addEvent(tr(`${router.label} descarga la imagen ${image.image} (${image.imageSizeMB} MB) para ${pod.id}.`, `${router.label} pulls the image ${image.image} (${image.imageSizeMB} MB) for ${pod.id}.`), 'info', { pod, stage: DEPLOYMENT_STAGES.PULLED });
    this.scheduler.after(pullSeconds, () => {
      this.cachedImageKeys.add(imageKey);
      this.startContainer(pod);
    });
    return true;
  }

  schedulePendingPods() {
    for (const pod of this.podsById.values()) {
      if (pod.state === POD_STATES.PENDING) {
        this.trySchedule(pod);
      }
    }
  }

  startContainer(pod) {
    if (!ACTIVE_STATES.has(pod.state)) {
      return;
    }
    const image = MICROSERVICES[pod.imageId];
    this.setState(pod, POD_STATES.STARTING, image.startupSeconds);
    this.scheduler.after(image.startupSeconds, () => {
      if (pod.state !== POD_STATES.STARTING) {
        return;
      }
      this.setState(pod, POD_STATES.RUNNING);
      const router = this.networkModel.getNode(pod.nodeId);
      this.addEvent(tr(`${image.label} en ejecución en ${router.label} (${pod.id}).`, `${image.label} running on ${router.label} (${pod.id}).`), 'success', { pod, stage: DEPLOYMENT_STAGES.READY });
      this.sendKubernetes(pod.nodeId, 'router', 'orchestrator', 'up', 'Pod status: Running', tr(`${pod.id} listo en ${router.label}`, `${pod.id} ready on ${router.label}`), 400);
    });
  }

  terminatePod(pod, reason) {
    if (!ACTIVE_STATES.has(pod.state)) {
      return;
    }
    const image = MICROSERVICES[pod.imageId];
    const router = this.networkModel.getNode(pod.nodeId);
    this.setState(pod, POD_STATES.TERMINATING, TERMINATION_SECONDS);
    this.addEvent(tr(`Se retira ${image.label} (${pod.id}) de ${router.label}: ${reason}.`, `${image.label} (${pod.id}) is removed from ${router.label}: ${reason}.`), 'info', { pod });
    this.scheduler.after(TERMINATION_SECONDS, () => {
      this.podsById.delete(pod.id);
      this.schedulePendingPods();
    });
  }

  // Random failures only when the user enables them; Kubernetes restarts crashed containers by itself
  checkFailures(isFailureInjectionEnabled, onCrash) {
    this.schedulePendingPods();
    if (!isFailureInjectionEnabled) {
      return;
    }
    for (const pod of this.podsById.values()) {
      if (pod.state !== POD_STATES.RUNNING || pod.imageId === 'telemetry' || !this.random.chance(CRASH_PROBABILITY_PER_CHECK)) {
        continue;
      }
      this.crashPod(pod);
      onCrash(pod);
    }
  }

  crashPod(pod) {
    const image = MICROSERVICES[pod.imageId];
    const router = this.networkModel.getNode(pod.nodeId);
    pod.restartCount += 1;
    this.setState(pod, POD_STATES.CRASHED, CRASH_RESTART_SECONDS);
    this.addEvent(tr(`${image.label} (${pod.id}) se ha caído en ${router.label}; Kubernetes lo reinicia.`, `${image.label} (${pod.id}) has crashed on ${router.label}; Kubernetes restarts it.`), 'error', { pod, stage: DEPLOYMENT_STAGES.STARTED });
    this.scheduler.after(CRASH_RESTART_SECONDS, () => {
      if (pod.state === POD_STATES.CRASHED) {
        this.startContainer(pod);
      }
    });
  }

  getPods() {
    return [...this.podsById.values()];
  }

  getDeployments() {
    return [...this.deploymentsByName.values()];
  }

  getSnapshot() {
    const now = this.getNow();
    const describePod = (pod) => ({
      id: pod.id,
      deploymentName: pod.deploymentName,
      imageId: pod.imageId,
      state: pod.state,
      reason: pod.reason,
      parameters: pod.parameters,
      cpuMillicores: pod.cpuMillicores,
      memoryMiB: pod.memoryMiB,
      restartCount: pod.restartCount,
      progress: pod.stateDurationSeconds > 0 ? Math.min(1, (now - pod.stateSince) / pod.stateDurationSeconds) : 1
    });
    return {
      isEnabled: this.isEnabled,
      nodes: this.networkModel.routers.map((router) => {
        const usage = this.getUsage(router.id);
        return {
          id: router.id,
          label: router.label,
          cpuCapacity: router.cpuMillicores,
          memoryCapacity: router.memoryMiB,
          cpuUsed: usage.cpuMillicores,
          memoryUsed: usage.memoryMiB,
          pods: [...this.podsById.values()].filter((pod) => pod.nodeId === router.id).map(describePod)
        };
      }),
      deployments: this.getDeployments().map((deployment) => {
        const pods = this.getDeploymentPods(deployment.name);
        return {
          ...structuredClone(deployment),
          readyReplicas: pods.filter((pod) => pod.state === POD_STATES.RUNNING).length,
          pendingReplicas: pods.filter((pod) => pod.state === POD_STATES.PENDING).length
        };
      }),
      cloudPods: this.isEnabled
        ? CLOUD_PODS.filter((pod) => !pod.requires || this.enabledCloudFeatures.has(pod.requires)).map((pod) => ({ ...pod, state: POD_STATES.RUNNING }))
        : [],
      recentEvents: [...this.recentEvents]
    };
  }
}
