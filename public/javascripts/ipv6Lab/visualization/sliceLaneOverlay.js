const MINIMUM_LANE_WIDTH_PX = 1.5;
const LANE_WIDTH_SCALE_PX = 10;
const LANE_GAP_PX = 1;
const NODE_CLEARANCE_PX = 20;
const DIMMED_LANE_OPACITY = 0.15;
const MINIMUM_VISIBLE_MBPS = 0.05;

// Draws every link as parallel lanes, one per slice, whose width grows with the traffic that slice carries
export class SliceLaneOverlay {
  constructor(canvasElement, topologyView) {
    this.canvas = canvasElement;
    this.context = canvasElement.getContext('2d');
    this.topologyView = topologyView;
    this.links = [];
    this.slices = [];
    this.linkSnapshots = {};
    this.isVisible = false;
    this.emphasizedSliceId = null;
    this.resizeObserver = new ResizeObserver(() => this.resizeCanvas());
    this.resizeObserver.observe(canvasElement.parentElement);
    this.resizeCanvas();
    requestAnimationFrame(() => this.drawFrame());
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

  setLinks(links) {
    this.links = links;
  }

  update(linkSnapshots, slices) {
    this.linkSnapshots = linkSnapshots;
    this.slices = slices;
  }

  setVisible(isVisible) {
    this.isVisible = isVisible;
  }

  setEmphasizedSlice(sliceId) {
    this.emphasizedSliceId = sliceId;
  }

  clear() {
    this.linkSnapshots = {};
  }

  drawFrame() {
    const { clientWidth, clientHeight } = this.canvas.parentElement;
    this.context.clearRect(0, 0, clientWidth, clientHeight);
    if (this.isVisible) {
      const zoom = this.topologyView.getZoom();
      for (const link of this.links) {
        this.drawLink(link, zoom);
      }
    }
    requestAnimationFrame(() => this.drawFrame());
  }

  drawLink(link, zoom) {
    const linkSnapshot = this.linkSnapshots[link.id];
    const start = this.topologyView.getRenderedNodePosition(link.source);
    const end = this.topologyView.getRenderedNodePosition(link.target);
    if (!linkSnapshot || !linkSnapshot.isUp || !start || !end) {
      return;
    }
    const length = Math.hypot(end.x - start.x, end.y - start.y);
    const clearance = NODE_CLEARANCE_PX * zoom;
    if (length <= clearance * 2) {
      return;
    }
    const direction = { x: (end.x - start.x) / length, y: (end.y - start.y) / length };
    const normal = { x: -direction.y, y: direction.x };
    const lanes = this.slices.map((slice) => {
      const carriedMbps = linkSnapshot.occupancyBySlice[slice.id] ? linkSnapshot.occupancyBySlice[slice.id].carriedMbps : 0;
      const width = carriedMbps > MINIMUM_VISIBLE_MBPS ? MINIMUM_LANE_WIDTH_PX + LANE_WIDTH_SCALE_PX * Math.sqrt(carriedMbps / linkSnapshot.capacityMbps) : 0;
      return { slice, width: width * Math.max(0.6, Math.min(zoom, 1.4)) };
    }).filter((lane) => lane.width > 0);
    const totalWidth = lanes.reduce((total, lane) => total + lane.width, 0) + LANE_GAP_PX * Math.max(0, lanes.length - 1);
    let offset = -totalWidth / 2;
    for (const lane of lanes) {
      const laneCenter = offset + lane.width / 2;
      offset += lane.width + LANE_GAP_PX;
      this.context.save();
      if (this.emphasizedSliceId && this.emphasizedSliceId !== lane.slice.id) {
        this.context.globalAlpha = DIMMED_LANE_OPACITY;
      }
      this.context.strokeStyle = lane.slice.color;
      this.context.lineWidth = lane.width;
      this.context.lineCap = 'butt';
      this.context.beginPath();
      this.context.moveTo(start.x + direction.x * clearance + normal.x * laneCenter, start.y + direction.y * clearance + normal.y * laneCenter);
      this.context.lineTo(end.x - direction.x * clearance + normal.x * laneCenter, end.y - direction.y * clearance + normal.y * laneCenter);
      this.context.stroke();
      this.context.restore();
    }
  }
}
