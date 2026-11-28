import { MICROSERVICES, CLOUD_PODS, POD_STATES, IMAGE_PULL_BANDWIDTH_MBPS } from '../catalog/microserviceCatalog.js';

const TERMINATION_SECONDS = 1;
const CRASH_RESTART_SECONDS = 4;
const CRASH_PROBABILITY_PER_CHECK = 0.03;
const RECENT_EVENT_LIMIT = 16;
const ACTIVE_STATES = new Set([POD_STATES.PENDING, POD_STATES.PULLING, POD_STATES.STARTING, POD_STATES.RUNNING, POD_STATES.CRASHED]);

// Minimal Kubernetes model: routers are worker nodes with CPU and memory; pods go Pending → Pulling → Starting → Running
export class CloudCluster {
  constructor({ networkModel, scheduler, controlPlane, random, getNow }) {
    this.networkModel = networkModel;
    this.scheduler = scheduler;
    this.controlPlane = controlPlane;
    this.random = random;
    this.getNow = getNow;
    this.podsById = new Map();
    this.recentEvents = [];
    this.nextPodNumber = 1;
  }

  bootstrap() {
    this.networkModel.routers.forEach((router, routerIndex) => {
      this.scheduler.after(1 + routerIndex * 0.2, () => this.deploy('telemetry', router.id, 'DaemonSet de telemetría'));
    });
  }

  addEvent(text, kind = 'info') {
    this.recentEvents.push({ time: this.getNow(), text, kind });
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
    const pod = this.findActivePod(imageId, nodeId);
    return Boolean(pod) && pod.state === POD_STATES.RUNNING;
  }

  getUsage(nodeId) {
    return this.getActivePods(nodeId).reduce(
      (usage, pod) => ({
        cpuMillicores: usage.cpuMillicores + MICROSERVICES[pod.imageId].cpuMillicores,
        memoryMiB: usage.memoryMiB + MICROSERVICES[pod.imageId].memoryMiB
      }),
      { cpuMillicores: 0, memoryMiB: 0 }
    );
  }

  setState(pod, state, durationSeconds = 0) {
    pod.state = state;
    pod.stateSince = this.getNow();
    pod.stateDurationSeconds = durationSeconds;
  }

  sendKubernetes(pod, fromRole, toRole, direction, message, detail, payloadBytes) {
    this.controlPlane.send({ protocolId: 'kubernetes', fromRole, toRole, nodeId: pod.nodeId, direction, message, detail, payloadBytes });
  }

  // Returns the existing pod when the image already runs on the node; null when the node cannot host it
  deploy(imageId, nodeId, reason) {
    const existingPod = this.findActivePod(imageId, nodeId);
    if (existingPod) {
      return existingPod;
    }
    const router = this.networkModel.getNode(nodeId);
    const image = MICROSERVICES[imageId];
    const usage = this.getUsage(nodeId);
    const pod = {
      id: `${imageId}-${this.nextPodNumber++}`,
      imageId,
      nodeId,
      reason,
      state: POD_STATES.PENDING,
      stateSince: this.getNow(),
      stateDurationSeconds: 0
    };
    this.podsById.set(pod.id, pod);
    this.sendKubernetes(pod, 'orchestrator', 'router', 'down', 'POST Pod', `${image.label} en ${router.label} · ${reason}`, 900);

    if (usage.cpuMillicores + image.cpuMillicores > router.cpuMillicores || usage.memoryMiB + image.memoryMiB > router.memoryMiB) {
      this.addEvent(`${image.label} no cabe en ${router.label}: CPU o memoria insuficientes (queda Pendiente).`, 'warning');
      return pod;
    }
    const pullSeconds = (image.imageSizeMB * 8) / IMAGE_PULL_BANDWIDTH_MBPS;
    this.setState(pod, POD_STATES.PULLING, pullSeconds);
    this.addEvent(`${router.label} descarga la imagen ${image.label} (${image.imageSizeMB} MB).`);
    this.scheduler.after(pullSeconds, () => this.startContainer(pod));
    return pod;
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
      this.addEvent(`${image.label} en ejecución en ${router.label}.`, 'success');
      this.sendKubernetes(pod, 'router', 'orchestrator', 'up', 'Pod status: Running', `${image.label} listo en ${router.label}`, 400);
    });
  }

  remove(podId, reason) {
    const pod = this.podsById.get(podId);
    if (!pod || !ACTIVE_STATES.has(pod.state)) {
      return;
    }
    const image = MICROSERVICES[pod.imageId];
    const router = this.networkModel.getNode(pod.nodeId);
    this.setState(pod, POD_STATES.TERMINATING, TERMINATION_SECONDS);
    this.sendKubernetes(pod, 'orchestrator', 'router', 'down', 'DELETE Pod', `${image.label} en ${router.label} · ${reason}`, 300);
    this.addEvent(`Se retira ${image.label} de ${router.label}: ${reason}.`);
    this.scheduler.after(TERMINATION_SECONDS, () => this.podsById.delete(pod.id));
  }

  // Random failures only when the user enables them; Kubernetes restarts crashed containers by itself
  checkFailures(isFailureInjectionEnabled, onCrash) {
    if (!isFailureInjectionEnabled) {
      return;
    }
    for (const pod of this.podsById.values()) {
      if (pod.state !== POD_STATES.RUNNING || pod.imageId === 'telemetry' || !this.random.chance(CRASH_PROBABILITY_PER_CHECK)) {
        continue;
      }
      const image = MICROSERVICES[pod.imageId];
      const router = this.networkModel.getNode(pod.nodeId);
      this.setState(pod, POD_STATES.CRASHED, CRASH_RESTART_SECONDS);
      this.addEvent(`${image.label} se ha caído en ${router.label}; Kubernetes lo reinicia.`, 'error');
      onCrash(pod);
      this.scheduler.after(CRASH_RESTART_SECONDS, () => {
        if (pod.state === POD_STATES.CRASHED) {
          this.startContainer(pod);
        }
      });
    }
  }

  getPods() {
    return [...this.podsById.values()];
  }

  getSnapshot() {
    const now = this.getNow();
    const describePod = (pod) => ({
      id: pod.id,
      imageId: pod.imageId,
      state: pod.state,
      reason: pod.reason,
      progress: pod.stateDurationSeconds > 0 ? Math.min(1, (now - pod.stateSince) / pod.stateDurationSeconds) : 1
    });
    return {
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
      cloudPods: CLOUD_PODS.map((pod) => ({ ...pod, state: POD_STATES.RUNNING })),
      recentEvents: [...this.recentEvents]
    };
  }
}
