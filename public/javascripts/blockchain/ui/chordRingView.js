import { RING_SIZE, RING_BITS } from '../chord/chordIdentifiers.js';
import { tr } from '../../i18n/language.js';

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const VIEW_SIZE = 400;
const CENTER = VIEW_SIZE / 2;
const RING_RADIUS = 150;
const PEER_RADIUS = 9;
const CROWDED_GAP = 10;
const LABEL_RADII = [RING_RADIUS - 26, RING_RADIUS - 50, RING_RADIUS - 74];
const COLORS = {
  ring: '#C5CFDA', tick: '#9AA9BA', peer: '#1E9E6A', peerJoining: '#7B3FB8', ghost: '#D5DDE6', selected: '#F2A900',
  finger: '#2F5BEA', successor: '#1E9E6A', predecessor: '#7B3FB8', lookup: '#E4572E', key: '#E4572E', miner: '#E0A100', attacker: '#C62828'
};

function createSvgElement(tagName, attributes = {}, text) {
  const element = document.createElementNS(SVG_NAMESPACE, tagName);
  for (const [name, value] of Object.entries(attributes)) {
    element.setAttribute(name, String(value));
  }
  if (text !== undefined) {
    element.textContent = text;
  }
  return element;
}

export function ringPoint(chordId, radius = RING_RADIUS) {
  const angle = (chordId / RING_SIZE) * 2 * Math.PI - Math.PI / 2;
  return { x: CENTER + radius * Math.cos(angle), y: CENTER + radius * Math.sin(angle) };
}

// Chord ring drawn in SVG: peers at their position, the selected peer's fingers and the latest lookup
export class ChordRingView {
  constructor({ containerElement, onPeerSelected }) {
    this.onPeerSelected = onPeerSelected;
    this.svg = createSvgElement('svg', { viewBox: `0 0 ${VIEW_SIZE} ${VIEW_SIZE}`, class: 'chord-ring-svg', role: 'img' });
    this.svg.setAttribute('aria-label', tr('Anillo Chord con los peers en su posición', 'Chord ring with the peers at their positions'));
    this.svg.appendChild(createSvgElement('defs')).innerHTML =
      `<marker id="ring-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${COLORS.lookup}"/></marker>` +
      `<marker id="finger-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="${COLORS.finger}"/></marker>`;
    this.staticLayer = this.svg.appendChild(createSvgElement('g'));
    this.relationLayer = this.svg.appendChild(createSvgElement('g'));
    this.lookupLayer = this.svg.appendChild(createSvgElement('g'));
    this.peerLayer = this.svg.appendChild(createSvgElement('g'));
    containerElement.appendChild(this.svg);
    this.drawStaticRing();
  }

  drawStaticRing() {
    this.staticLayer.appendChild(createSvgElement('circle', { cx: CENTER, cy: CENTER, r: RING_RADIUS, fill: 'none', stroke: COLORS.ring, 'stroke-width': 2 }));
    for (let position = 0; position < RING_SIZE; position += RING_SIZE / 16) {
      const inner = ringPoint(position, RING_RADIUS - 6);
      const outer = ringPoint(position, RING_RADIUS + 6);
      this.staticLayer.appendChild(createSvgElement('line', { x1: inner.x, y1: inner.y, x2: outer.x, y2: outer.y, stroke: COLORS.tick, 'stroke-width': 1 }));
      if (position % (RING_SIZE / 8) === 0) {
        const label = ringPoint(position, RING_RADIUS + 34);
        this.staticLayer.appendChild(createSvgElement('text', { x: label.x, y: label.y + 4, class: 'ring-tick-label', 'text-anchor': 'middle' }, String(position)));
      }
    }
    this.staticLayer.appendChild(createSvgElement('text', { x: CENTER, y: CENTER - 6, class: 'ring-center-label', 'text-anchor': 'middle' }, `m = ${RING_BITS}`));
    this.staticLayer.appendChild(createSvgElement('text', { x: CENTER, y: CENTER + 14, class: 'ring-center-sub', 'text-anchor': 'middle' }, tr(`${RING_SIZE} posiciones`, `${RING_SIZE} positions`)));
  }

  render({ peers, selectedPeerId, lookup, minerPeerIds = new Set(), attackerPeerIds = new Set() }) {
    this.relationLayer.replaceChildren();
    this.lookupLayer.replaceChildren();
    this.peerLayer.replaceChildren();
    const peerById = new Map(peers.map((peer) => [peer.peerId, peer]));
    const selected = peerById.get(selectedPeerId);
    if (selected?.state) {
      this.drawRelations(selected);
    }
    if (lookup) {
      this.drawLookup(lookup);
    }
    const labelRadiusById = this.placeLabels(peers);
    for (const peer of peers) {
      this.drawPeer(peer, peer.peerId === selectedPeerId, minerPeerIds.has(peer.peerId), attackerPeerIds.has(peer.peerId), labelRadiusById.get(peer.peerId));
    }
  }

  // Peers that sit close together on the ring get their labels at staggered depths so they do not overlap
  placeLabels(peers) {
    const online = peers.filter((peer) => peer.isOnline).sort((first, second) => first.chordId - second.chordId);
    const radiusById = new Map();
    let previous = null;
    let level = 0;
    for (const peer of online) {
      level = previous && peer.chordId - previous.chordId < CROWDED_GAP ? (level + 1) % LABEL_RADII.length : 0;
      radiusById.set(peer.peerId, LABEL_RADII[level]);
      previous = peer;
    }
    return radiusById;
  }

  drawRelations(peer) {
    const origin = ringPoint(peer.chordId, RING_RADIUS - PEER_RADIUS);
    const drawnTargets = new Set();
    peer.state.fingers.forEach((finger) => {
      if (!finger.node || finger.node.peerId === peer.peerId || drawnTargets.has(finger.node.peerId)) {
        return;
      }
      drawnTargets.add(finger.node.peerId);
      const target = ringPoint(finger.node.chordId, RING_RADIUS - PEER_RADIUS - 2);
      this.relationLayer.appendChild(createSvgElement('line', {
        x1: origin.x, y1: origin.y, x2: target.x, y2: target.y, stroke: COLORS.finger, 'stroke-width': 1.5, opacity: 0.55, 'marker-end': 'url(#finger-arrow)'
      }));
    });
    peer.state.fingers.forEach((finger) => {
      const startPoint = ringPoint(finger.start, RING_RADIUS + 12);
      this.relationLayer.appendChild(createSvgElement('circle', { cx: startPoint.x, cy: startPoint.y, r: 2.5, fill: COLORS.finger, opacity: 0.8 }));
    });
    if (peer.state.predecessor) {
      this.drawArc(peer.state.predecessor.chordId, peer.chordId, COLORS.predecessor, RING_RADIUS + 20);
    }
    if (peer.state.successorList[0]) {
      this.drawArc(peer.chordId, peer.state.successorList[0].chordId, COLORS.successor, RING_RADIUS + 20);
    }
  }

  // Clockwise arc outside the ring between two positions
  drawArc(fromId, toId, color, radius) {
    const span = ((toId - fromId + RING_SIZE) % RING_SIZE) || RING_SIZE;
    const start = ringPoint(fromId, radius);
    const end = ringPoint(fromId + span, radius);
    const largeArc = span > RING_SIZE / 2 ? 1 : 0;
    this.relationLayer.appendChild(createSvgElement('path', {
      d: `M ${start.x} ${start.y} A ${radius} ${radius} 0 ${largeArc} 1 ${end.x} ${end.y}`, fill: 'none', stroke: color, 'stroke-width': 3, opacity: 0.6
    }));
  }

  drawLookup(lookup) {
    const keyPoint = ringPoint(lookup.key, RING_RADIUS);
    const keyMarker = createSvgElement('path', {
      d: `M ${keyPoint.x} ${keyPoint.y - 8} L ${keyPoint.x + 7} ${keyPoint.y + 5} L ${keyPoint.x - 7} ${keyPoint.y + 5} Z`, fill: COLORS.key
    });
    keyMarker.appendChild(createSvgElement('title', {}, tr(`Clave ${lookup.key}`, `Key ${lookup.key}`)));
    this.lookupLayer.appendChild(keyMarker);
    const hops = lookup.overlayHops.filter((hop) => hop.chordId !== null);
    hops.slice(1).forEach((hop, index) => {
      const from = ringPoint(hops[index].chordId, RING_RADIUS - PEER_RADIUS - 2);
      const to = ringPoint(hop.chordId, RING_RADIUS - PEER_RADIUS - 2);
      const middle = { x: (from.x + to.x) / 2 * 0.8 + CENTER * 0.2, y: (from.y + to.y) / 2 * 0.8 + CENTER * 0.2 };
      this.lookupLayer.appendChild(createSvgElement('path', {
        d: `M ${from.x} ${from.y} Q ${middle.x} ${middle.y} ${to.x} ${to.y}`, fill: 'none', stroke: COLORS.lookup, 'stroke-width': 2.5, 'marker-end': 'url(#ring-arrow)'
      }));
      this.lookupLayer.appendChild(createSvgElement('text', { x: middle.x, y: middle.y, class: 'ring-hop-label', 'text-anchor': 'middle' }, String(index + 1)));
    });
  }

  drawPeer(peer, isSelected, isMiner, isAttacker = false, labelRadius = LABEL_RADII[0]) {
    const point = ringPoint(peer.chordId);
    const isJoined = peer.isOnline && peer.state?.isJoined;
    const honestFill = isMiner ? COLORS.miner : COLORS.peer;
    const fill = !peer.isOnline ? COLORS.ghost : isJoined ? (isAttacker ? COLORS.attacker : honestFill) : COLORS.peerJoining;
    const group = createSvgElement('g', { class: `ring-peer${peer.isOnline ? '' : ' is-offline'}`, tabindex: peer.isOnline ? 0 : -1 });
    group.appendChild(createSvgElement('circle', {
      cx: point.x, cy: point.y, r: isSelected ? PEER_RADIUS + 3 : PEER_RADIUS, fill,
      stroke: isSelected ? COLORS.selected : '#FFFFFF', 'stroke-width': isSelected ? 4 : 2
    }));
    if (peer.isOnline) {
      const labelPoint = ringPoint(peer.chordId, labelRadius);
      const label = createSvgElement('text', { x: labelPoint.x, y: labelPoint.y - 1, class: `ring-peer-label${isSelected ? ' is-selected' : ''}`, 'text-anchor': 'middle' });
      label.appendChild(createSvgElement('tspan', { x: labelPoint.x }, peer.peerId));
      label.appendChild(createSvgElement('tspan', { x: labelPoint.x, dy: 11, class: 'ring-peer-id' }, `#${peer.chordId}`));
      group.appendChild(label);
    }
    if (peer.isCrashed) {
      const arm = PEER_RADIUS * 0.55;
      group.appendChild(createSvgElement('path', {
        d: `M ${point.x - arm} ${point.y - arm} L ${point.x + arm} ${point.y + arm} M ${point.x + arm} ${point.y - arm} L ${point.x - arm} ${point.y + arm}`, stroke: COLORS.attacker, 'stroke-width': 2.5
      }));
    }
    const absence = peer.isCrashed ? tr('apagado', 'switched off') : tr('fuera del anillo', 'off the ring');
    group.appendChild(createSvgElement('title', {}, `${peer.peerId} · ID ${peer.chordId}${peer.isOnline ? '' : ` · ${absence}`}`));
    if (peer.isOnline) {
      group.addEventListener('click', () => this.onPeerSelected(peer.peerId));
      group.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          this.onPeerSelected(peer.peerId);
        }
      });
    }
    this.peerLayer.appendChild(group);
  }
}
