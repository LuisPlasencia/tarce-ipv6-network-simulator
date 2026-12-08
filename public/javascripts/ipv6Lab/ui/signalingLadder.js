import { tr } from '../../i18n/language.js';

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const LANE_HEADER_HEIGHT = 34;
const ROW_HEIGHT = 30;
const SIDE_MARGIN = 60;

function createSvgElement(tagName, attributes, textContent) {
  const element = document.createElementNS(SVG_NAMESPACE, tagName);
  for (const [name, value] of Object.entries(attributes)) {
    element.setAttribute(name, value);
  }
  if (textContent !== undefined) {
    element.textContent = textContent;
  }
  return element;
}

// Sequence ("ladder") diagram: one vertical lane per role and one arrow per message, newest at the bottom
export function renderSignalingLadder(containerElement, { lanes, messages, describeMessage, colorOf, width = 760 }) {
  const laneIds = Object.keys(lanes);
  const laneSpacing = (width - SIDE_MARGIN * 2) / Math.max(1, laneIds.length - 1);
  const laneX = Object.fromEntries(laneIds.map((laneId, laneIndex) => [laneId, SIDE_MARGIN + laneIndex * laneSpacing]));
  const height = LANE_HEADER_HEIGHT + Math.max(1, messages.length) * ROW_HEIGHT + 10;
  const svg = createSvgElement('svg', { viewBox: `0 0 ${width} ${height}`, class: 'ladder-diagram', role: 'img', 'aria-label': tr('Diagrama de secuencia de mensajes', 'Message sequence diagram') });
  const definitions = createSvgElement('defs', {});
  const marker = createSvgElement('marker', { id: `arrow-${containerElement.id}`, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 6, markerHeight: 6, orient: 'auto-start-reverse' });
  marker.appendChild(createSvgElement('path', { d: 'M0 0 L10 5 L0 10 z', fill: 'context-stroke' }));
  definitions.appendChild(marker);
  svg.appendChild(definitions);

  for (const laneId of laneIds) {
    svg.appendChild(createSvgElement('text', { x: laneX[laneId], y: 16, 'text-anchor': 'middle', class: 'ladder-lane-title' }, lanes[laneId]));
    svg.appendChild(createSvgElement('line', { x1: laneX[laneId], y1: 24, x2: laneX[laneId], y2: height, class: 'ladder-lane' }));
  }
  messages.forEach((message, messageIndex) => {
    const y = LANE_HEADER_HEIGHT + messageIndex * ROW_HEIGHT + 18;
    const fromX = laneX[message.fromRole];
    const toX = laneX[message.toRole];
    const color = colorOf(message);
    if (fromX === undefined || toX === undefined) {
      return;
    }
    if (fromX === toX) {
      svg.appendChild(createSvgElement('path', { d: `M${fromX} ${y - 6} h18 v10 h-16`, fill: 'none', stroke: color, 'stroke-width': 1.5, 'marker-end': `url(#arrow-${containerElement.id})` }));
    } else {
      svg.appendChild(createSvgElement('line', { x1: fromX, y1: y, x2: toX, y2: y, stroke: color, 'stroke-width': 1.5, 'marker-end': `url(#arrow-${containerElement.id})` }));
    }
    const labelX = fromX === toX ? fromX + 24 : (fromX + toX) / 2;
    svg.appendChild(createSvgElement('text', { x: labelX, y: y - 5, 'text-anchor': fromX === toX ? 'start' : 'middle', class: 'ladder-message', fill: color }, describeMessage(message)));
  });
  containerElement.replaceChildren(svg);
}
