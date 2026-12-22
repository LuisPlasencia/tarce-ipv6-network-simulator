import { AGENT_STAGES } from '../engine/journeyStages.js';
import { tr } from '../../i18n/language.js';

const PULSE_PERIOD_MS = 1400;
const NODE_RING_RADIUS_PX = 27;
const LINK_HALO_WIDTH_PX = 16;
const LABEL_HEIGHT_PX = 20;
const LABEL_PADDING_PX = 8;
const LABEL_OFFSET_Y_PX = 68;
const ROLLED_BACK_LOOK = { color: '#C62828', text: tr('Deshecho', 'Undone') };
const LOOK_BY_STAGE = {
  [AGENT_STAGES.OBSERVED]: { color: '#B26A00', text: tr('Algo va mal aquí', 'Something is wrong here'), networkText: tr('Algo va mal en la red', 'Something is wrong in the network') },
  [AGENT_STAGES.REASONED]: { color: '#B23A8A', text: tr('Pensando qué hacer', 'Thinking what to do') },
  [AGENT_STAGES.ACTED]: { color: '#2F5BEA', text: tr('Aplicando el cambio', 'Applying the change') },
  [AGENT_STAGES.VERIFIED]: { color: '#1E7F52', text: tr('Comprobado', 'Checked') }
};

// Points at the routers and links that the followed decision is about, in the colour of its stage of the loop
export class AgentFocusOverlay {
  constructor(canvasElement, topologyView, { findLink }) {
    this.canvas = canvasElement;
    this.context = canvasElement.getContext('2d');
    this.topologyView = topologyView;
    this.findLink = findLink;
    this.focus = null;
    this.prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    new ResizeObserver(() => this.resizeCanvas()).observe(canvasElement.parentElement);
    this.resizeCanvas();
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

  // Only animates while there is something to point at
  show(journey) {
    const wasIdle = !this.focus;
    const card = journey?.card;
    this.focus = card && journey.toldStage ? { targetIds: card.targetIds, look: card.status === 'rolled-back' && journey.toldStage === AGENT_STAGES.VERIFIED ? ROLLED_BACK_LOOK : LOOK_BY_STAGE[journey.toldStage] } : null;
    if (wasIdle && this.focus) {
      requestAnimationFrame((timestamp) => this.drawFrame(timestamp));
    }
  }

  drawFrame(timestamp) {
    const { clientWidth, clientHeight } = this.canvas.parentElement;
    this.context.clearRect(0, 0, clientWidth, clientHeight);
    if (!this.focus) {
      return;
    }
    const pulse = this.prefersReducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin((2 * Math.PI * timestamp) / PULSE_PERIOD_MS);
    const anchors = this.focus.targetIds.map((targetId) => this.drawTarget(targetId, this.focus.look.color, pulse)).filter(Boolean);
    if (anchors.length > 0) {
      this.drawLabel(anchors, this.focus.look, clientWidth);
    }
    requestAnimationFrame((nextTimestamp) => this.drawFrame(nextTimestamp));
  }

  // Returns the point the label can hang from
  drawTarget(targetId, color, pulse) {
    const link = this.findLink(targetId);
    this.context.save();
    this.context.strokeStyle = color;
    this.context.globalAlpha = 0.25 + 0.35 * pulse;
    const anchor = link ? this.drawLinkHalo(link) : this.drawNodeRing(targetId, pulse);
    this.context.restore();
    return anchor;
  }

  drawLinkHalo(link) {
    const [start, end] = [link.source, link.target].map((nodeId) => this.topologyView.getRenderedNodePosition(nodeId));
    if (!start || !end) {
      return null;
    }
    this.context.lineWidth = LINK_HALO_WIDTH_PX * this.topologyView.getZoom();
    this.context.lineCap = 'round';
    this.context.beginPath();
    this.context.moveTo(start.x, start.y);
    this.context.lineTo(end.x, end.y);
    this.context.stroke();
    return { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
  }

  drawNodeRing(nodeId, pulse) {
    const position = this.topologyView.getRenderedNodePosition(nodeId);
    if (!position) {
      return null;
    }
    this.context.lineWidth = 5;
    this.context.beginPath();
    this.context.arc(position.x, position.y, (NODE_RING_RADIUS_PX + 5 * pulse) * this.topologyView.getZoom(), 0, 2 * Math.PI);
    this.context.stroke();
    return position;
  }

  // One target gets the label next to it; for decisions about the whole network it goes in the middle
  drawLabel(anchors, look, availableWidth) {
    const context = this.context;
    const isWholeNetwork = anchors.length > 2;
    const text = (isWholeNetwork && look.networkText) || look.text;
    const x = isWholeNetwork ? anchors.reduce((total, anchor) => total + anchor.x, 0) / anchors.length : anchors[0].x;
    const y = isWholeNetwork ? anchors.reduce((total, anchor) => total + anchor.y, 0) / anchors.length : anchors[0].y + LABEL_OFFSET_Y_PX * this.topologyView.getZoom();
    context.save();
    context.font = '600 12px Barlow, Helvetica Neue, Arial, sans-serif';
    const width = context.measureText(text).width + 2 * LABEL_PADDING_PX;
    const left = Math.max(4, Math.min(availableWidth - width - 4, x - width / 2));
    context.fillStyle = look.color;
    context.beginPath();
    context.roundRect(left, y - LABEL_HEIGHT_PX / 2, width, LABEL_HEIGHT_PX, 10);
    context.fill();
    context.fillStyle = '#FFFFFF';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(text, left + width / 2, y + 0.5);
    context.restore();
  }
}
