import { MICROSERVICES, POD_STATES, IMAGE_PULL_BANDWIDTH_MBPS } from '../catalog/microserviceCatalog.js';

const CONTAINER_SIZE_PX = 15;
const CONTAINER_GAP_PX = 3;
const ROUTER_OFFSET_Y_PX = 36;
const CLOUD_OFFSET_Y_PX = 44;
const CLOUD_CHIP_WIDTH_PX = 34;
const CRASH_COLOR = '#C62828';
// Containers follow the graph zoom within these limits so they stay readable without covering the nodes
const MINIMUM_DRAWING_SCALE = 0.45;
const MAXIMUM_DRAWING_SCALE = 1.2;

function roundedRectangle(context, x, y, width, height, radius) {
  context.beginPath();
  context.moveTo(x + radius, y);
  context.arcTo(x + width, y, x + width, y + height, radius);
  context.arcTo(x + width, y + height, x, y + height, radius);
  context.arcTo(x, y + height, x, y, radius);
  context.arcTo(x, y, x + width, y, radius);
  context.closePath();
}

// Draws the containers of each router next to it and animates image pulls from the cloud to the router
export class ContainerOverlay {
  constructor(canvasElement, topologyView) {
    this.canvas = canvasElement;
    this.context = canvasElement.getContext('2d');
    this.topologyView = topologyView;
    this.clusterSnapshot = null;
    this.cloudNodeId = null;
    this.snapshotReceivedAt = 0;
    this.simulatedSecondsPerRealSecond = 1;
    this.isRunning = false;
    this.drawingScale = 1;
    this.hitRegions = [];
    this.resizeObserver = new ResizeObserver(() => this.resizeCanvas());
    this.resizeObserver.observe(canvasElement.parentElement);
    this.resizeCanvas();
    requestAnimationFrame((timestamp) => this.drawFrame(timestamp));
  }

  resizeCanvas() {
    const pixelRatio = window.devicePixelRatio || 1;
    const { clientWidth, clientHeight } = this.canvas.parentElement;
    this.canvas.width = clientWidth * pixelRatio;
    this.canvas.height = clientHeight * pixelRatio;
    this.canvas.style.width = `${clientWidth}px`;
    this.canvas.style.height = `${clientHeight}px`;
    this.context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  }

  update(clusterSnapshot, cloudNodeId) {
    this.clusterSnapshot = clusterSnapshot;
    this.cloudNodeId = cloudNodeId;
    this.snapshotReceivedAt = performance.now();
  }

  setPlayback({ isRunning, simulatedSecondsPerRealSecond }) {
    this.isRunning = isRunning;
    this.simulatedSecondsPerRealSecond = simulatedSecondsPerRealSecond;
  }

  clear() {
    this.clusterSnapshot = null;
  }

  // Progress keeps moving between snapshots so that pulls animate smoothly
  estimateProgress(pod, timestamp, durationSeconds) {
    if (!this.isRunning || !durationSeconds) {
      return pod.progress;
    }
    const elapsedSimulatedSeconds = ((timestamp - this.snapshotReceivedAt) / 1000) * this.simulatedSecondsPerRealSecond;
    return Math.min(1, pod.progress + elapsedSimulatedSeconds / durationSeconds);
  }

  drawFrame(timestamp) {
    const { clientWidth, clientHeight } = this.canvas.parentElement;
    this.context.clearRect(0, 0, clientWidth, clientHeight);
    this.drawingScale = Math.min(MAXIMUM_DRAWING_SCALE, Math.max(MINIMUM_DRAWING_SCALE, this.topologyView.getZoom()));
    this.hitRegions = [];
    if (this.clusterSnapshot) {
      this.drawCloudPods();
      for (const node of this.clusterSnapshot.nodes) {
        this.drawRouterPods(node, timestamp);
      }
    }
    requestAnimationFrame((nextTimestamp) => this.drawFrame(nextTimestamp));
  }

  scaled(sizePx) {
    return sizePx * this.drawingScale;
  }

  drawCloudPods() {
    const cloudPosition = this.cloudNodeId ? this.topologyView.getRenderedNodePosition(this.cloudNodeId) : null;
    if (!cloudPosition) {
      return;
    }
    const pods = this.clusterSnapshot.cloudPods;
    const totalWidth = pods.length * (this.scaled(CLOUD_CHIP_WIDTH_PX) + this.scaled(CONTAINER_GAP_PX)) - this.scaled(CONTAINER_GAP_PX);
    pods.forEach((pod, podIndex) => {
      const x = cloudPosition.x - totalWidth / 2 + podIndex * (this.scaled(CLOUD_CHIP_WIDTH_PX) + this.scaled(CONTAINER_GAP_PX));
      const y = cloudPosition.y + this.scaled(CLOUD_OFFSET_Y_PX);
      this.context.fillStyle = pod.color;
      roundedRectangle(this.context, x, y, this.scaled(CLOUD_CHIP_WIDTH_PX), this.scaled(CONTAINER_SIZE_PX), this.scaled(3));
      this.context.fill();
      this.drawCenteredText(pod.shortLabel, x + this.scaled(CLOUD_CHIP_WIDTH_PX) / 2, y + this.scaled(CONTAINER_SIZE_PX) / 2, '#FFFFFF');
      this.hitRegions.push({ x, y, width: this.scaled(CLOUD_CHIP_WIDTH_PX), height: this.scaled(CONTAINER_SIZE_PX), pod: { cloudPodId: pod.id } });
    });
  }

  drawRouterPods(node, timestamp) {
    const routerPosition = this.topologyView.getRenderedNodePosition(node.id);
    const cloudPosition = this.cloudNodeId ? this.topologyView.getRenderedNodePosition(this.cloudNodeId) : null;
    if (!routerPosition) {
      return;
    }
    const totalWidth = node.pods.length * (this.scaled(CONTAINER_SIZE_PX) + this.scaled(CONTAINER_GAP_PX)) - this.scaled(CONTAINER_GAP_PX);
    node.pods.forEach((pod, podIndex) => {
      const slotX = routerPosition.x - totalWidth / 2 + podIndex * (this.scaled(CONTAINER_SIZE_PX) + this.scaled(CONTAINER_GAP_PX));
      const slotY = routerPosition.y - this.scaled(ROUTER_OFFSET_Y_PX);
      const image = MICROSERVICES[pod.imageId];
      if (pod.state === POD_STATES.PULLING && cloudPosition) {
        const progress = this.estimateProgress(pod, timestamp, (image.imageSizeMB * 8) / IMAGE_PULL_BANDWIDTH_MBPS);
        this.drawPullingContainer(image, cloudPosition, { x: slotX, y: slotY }, progress);
        return;
      }
      this.drawContainer(image, pod, slotX, slotY, timestamp);
      this.hitRegions.push({ x: slotX, y: slotY, width: this.scaled(CONTAINER_SIZE_PX), height: this.scaled(CONTAINER_SIZE_PX), pod });
    });
  }

  drawPullingContainer(image, cloudPosition, slot, progress) {
    const x = cloudPosition.x + (slot.x - cloudPosition.x) * progress;
    const y = cloudPosition.y + (slot.y - cloudPosition.y) * progress;
    const context = this.context;
    context.save();
    context.setLineDash([3, 3]);
    context.strokeStyle = image.color;
    context.beginPath();
    context.moveTo(cloudPosition.x, cloudPosition.y);
    context.lineTo(slot.x + this.scaled(CONTAINER_SIZE_PX) / 2, slot.y + this.scaled(CONTAINER_SIZE_PX) / 2);
    context.stroke();
    context.setLineDash([]);
    context.fillStyle = image.color;
    roundedRectangle(context, x, y, this.scaled(CONTAINER_SIZE_PX), this.scaled(CONTAINER_SIZE_PX), this.scaled(3));
    context.fill();
    context.restore();
  }

  drawContainer(image, pod, x, y, timestamp) {
    const context = this.context;
    context.save();
    if (pod.state === POD_STATES.PENDING) {
      context.setLineDash([2, 2]);
      context.strokeStyle = '#5F6B78';
      roundedRectangle(context, x, y, this.scaled(CONTAINER_SIZE_PX), this.scaled(CONTAINER_SIZE_PX), this.scaled(3));
      context.stroke();
      this.drawCenteredText('…', x + this.scaled(CONTAINER_SIZE_PX) / 2, y + this.scaled(CONTAINER_SIZE_PX) / 2, '#5F6B78');
    } else if (pod.state === POD_STATES.CRASHED) {
      context.fillStyle = CRASH_COLOR;
      roundedRectangle(context, x, y, this.scaled(CONTAINER_SIZE_PX), this.scaled(CONTAINER_SIZE_PX), this.scaled(3));
      context.fill();
      this.drawCenteredText('✕', x + this.scaled(CONTAINER_SIZE_PX) / 2, y + this.scaled(CONTAINER_SIZE_PX) / 2, '#FFFFFF');
    } else {
      // Starting containers blink; terminating ones fade out
      const isStarting = pod.state === POD_STATES.STARTING;
      context.globalAlpha = pod.state === POD_STATES.TERMINATING ? 0.3 : isStarting ? 0.45 + 0.35 * Math.abs(Math.sin(timestamp / 250)) : 1;
      context.fillStyle = image.color;
      roundedRectangle(context, x, y, this.scaled(CONTAINER_SIZE_PX), this.scaled(CONTAINER_SIZE_PX), this.scaled(3));
      context.fill();
      context.globalAlpha = 1;
      this.drawCenteredText(image.shortLabel.slice(0, 3), x + this.scaled(CONTAINER_SIZE_PX) / 2, y + this.scaled(CONTAINER_SIZE_PX) / 2, '#FFFFFF', 7);
    }
    context.restore();
  }

  // The pod drawn under a pointer position given in client coordinates, or null
  findPodAt(clientX, clientY) {
    const bounds = this.canvas.getBoundingClientRect();
    const x = clientX - bounds.left;
    const y = clientY - bounds.top;
    const region = this.hitRegions.find((candidate) => x >= candidate.x && x <= candidate.x + candidate.width && y >= candidate.y && y <= candidate.y + candidate.height);
    return region ? region.pod : null;
  }

  drawCenteredText(text, x, y, color, fontSize = 9) {
    const context = this.context;
    context.fillStyle = color;
    context.font = `600 ${this.scaled(fontSize)}px Barlow, Helvetica Neue, Arial, sans-serif`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(text, x, y + 0.5);
  }
}
