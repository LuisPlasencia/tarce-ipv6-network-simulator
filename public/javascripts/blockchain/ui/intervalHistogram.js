import { tr } from '../../i18n/language.js';
import { createElement, createTable } from './domHelpers.js';
import { formatNumber } from './blockchainFormat.js';

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const WIDTH = 560;
const HEIGHT = 220;
const PADDING = { top: 14, right: 12, bottom: 38, left: 40 };
const BIN_COUNT = 10;
const BAR_COLOR = '#E0A100';
const CURVE_COLOR = '#2F5BEA';

function svgElement(tagName, attributes = {}, text = null) {
  const element = document.createElementNS(SVG_NAMESPACE, tagName);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  if (text !== null) element.textContent = text;
  return element;
}

// Observed times between blocks against what an exponential with the same mean predicts for each bin
export function buildIntervalBins(intervals, meanSeconds) {
  const binWidth = Math.max(1, Math.ceil((meanSeconds * 3) / BIN_COUNT));
  const bins = Array.from({ length: BIN_COUNT }, (unused, index) => ({ from: index * binWidth, to: (index + 1) * binWidth, observed: 0, expected: 0 }));
  for (const interval of intervals) {
    bins[Math.min(BIN_COUNT - 1, Math.floor(interval / binWidth))].observed += 1;
  }
  bins.forEach((bin, index) => {
    const upper = index === BIN_COUNT - 1 ? Infinity : bin.to;
    bin.expected = intervals.length * (Math.exp(-bin.from / meanSeconds) - Math.exp(-upper / meanSeconds));
  });
  return bins;
}

export function renderIntervalHistogram(containerElement, intervals, meanSeconds) {
  if (intervals.length < 5 || !meanSeconds) {
    containerElement.replaceChildren(createElement('p', 'panel-hint', tr('Hacen falta al menos 5 bloques para dibujar el histograma.', 'At least 5 blocks are needed to draw the histogram.')));
    return;
  }
  const bins = buildIntervalBins(intervals, meanSeconds);
  const maximum = Math.max(1, ...bins.map((bin) => Math.max(bin.observed, bin.expected)));
  const plotWidth = WIDTH - PADDING.left - PADDING.right;
  const plotHeight = HEIGHT - PADDING.top - PADDING.bottom;
  const slot = plotWidth / bins.length;
  const yOf = (value) => PADDING.top + plotHeight - (value / maximum) * plotHeight;
  const svg = svgElement('svg', { viewBox: `0 0 ${WIDTH} ${HEIGHT}`, class: 'interval-histogram', role: 'img', 'aria-label': tr('Histograma del tiempo entre bloques', 'Histogram of the time between blocks') });
  for (const fraction of [0.5, 1]) {
    const y = yOf(maximum * fraction);
    svg.appendChild(svgElement('line', { x1: PADDING.left, x2: WIDTH - PADDING.right, y1: y, y2: y, class: 'histogram-grid' }));
    svg.appendChild(svgElement('text', { x: PADDING.left - 6, y: y + 4, class: 'histogram-axis-label', 'text-anchor': 'end' }, formatNumber(maximum * fraction, 0)));
  }
  svg.appendChild(svgElement('line', { x1: PADDING.left, x2: WIDTH - PADDING.right, y1: yOf(0), y2: yOf(0), class: 'histogram-baseline' }));
  const curvePoints = [];
  bins.forEach((bin, index) => {
    const x = PADDING.left + index * slot;
    const barHeight = yOf(0) - yOf(bin.observed);
    const label = index === bins.length - 1 ? `≥ ${bin.from} s` : `${bin.from}–${bin.to} s`;
    const group = svgElement('g', { class: 'histogram-bin' });
    group.appendChild(svgElement('rect', { x: x, y: PADDING.top, width: slot, height: plotHeight, class: 'histogram-hit' }));
    if (bin.observed > 0) {
      group.appendChild(svgElement('path', { d: roundedTopBar(x + 2, yOf(bin.observed), slot - 4, barHeight), fill: BAR_COLOR }));
    }
    group.appendChild(svgElement('title', {}, tr(`${label}: ${bin.observed} observados, ${formatNumber(bin.expected, 1)} esperados`, `${label}: ${bin.observed} observed, ${formatNumber(bin.expected, 1)} expected`)));
    svg.appendChild(group);
    curvePoints.push(`${x + slot / 2},${yOf(bin.expected)}`);
    // Ticks sit on the bin boundaries; the last bin is open-ended
    svg.appendChild(svgElement('text', { x, y: HEIGHT - PADDING.bottom + 14, class: 'histogram-axis-label', 'text-anchor': 'middle' }, String(bin.from)));
    if (index === bins.length - 1) {
      svg.appendChild(svgElement('text', { x: x + slot / 2, y: HEIGHT - PADDING.bottom + 14, class: 'histogram-axis-label', 'text-anchor': 'middle' }, '→'));
    }
  });
  svg.appendChild(svgElement('polyline', { points: curvePoints.join(' '), fill: 'none', stroke: CURVE_COLOR, 'stroke-width': 2, class: 'histogram-curve' }));
  curvePoints.forEach((point) => {
    const [x, y] = point.split(',');
    svg.appendChild(svgElement('circle', { cx: x, cy: y, r: 4, fill: CURVE_COLOR, stroke: '#FFFFFF', 'stroke-width': 2 }));
  });
  svg.appendChild(svgElement('text', { x: PADDING.left + plotWidth / 2, y: HEIGHT - 6, class: 'histogram-axis-label', 'text-anchor': 'middle' }, tr('segundos entre un bloque y el siguiente', 'seconds between one block and the next')));
  const legend = createElement('ul', 'ring-legend');
  const observedItem = createElement('li');
  const observedSwatch = createElement('span', 'legend-dot');
  observedSwatch.style.background = BAR_COLOR;
  observedItem.append(observedSwatch, tr(`Observado (${intervals.length} intervalos)`, `Observed (${intervals.length} intervals)`));
  const expectedItem = createElement('li');
  const expectedSwatch = createElement('span', 'legend-line');
  expectedSwatch.style.background = CURVE_COLOR;
  expectedItem.append(expectedSwatch, tr(`Exponencial con media ${formatNumber(meanSeconds, 1)} s`, `Exponential with mean ${formatNumber(meanSeconds, 1)} s`));
  legend.append(observedItem, expectedItem);
  const tableView = createElement('details', 'histogram-table');
  tableView.appendChild(createElement('summary', '', tr('Ver como tabla', 'Show as a table')));
  tableView.appendChild(createTable([tr('Intervalo', 'Interval'), tr('Observados', 'Observed'), tr('Esperados', 'Expected')], bins.map((bin, index) => [
    index === bins.length - 1 ? `≥ ${bin.from} s` : `${bin.from}–${bin.to} s`, String(bin.observed), formatNumber(bin.expected, 1)
  ])));
  const wasOpen = containerElement.querySelector('details.histogram-table')?.open;
  tableView.open = Boolean(wasOpen);
  containerElement.replaceChildren(legend, svg, tableView);
}

function roundedTopBar(x, y, width, height) {
  const radius = Math.min(4, height, width / 2);
  return `M ${x} ${y + height} V ${y + radius} Q ${x} ${y} ${x + radius} ${y} H ${x + width - radius} Q ${x + width} ${y} ${x + width} ${y + radius} V ${y + height} Z`;
}
