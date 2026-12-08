import { ACCESS_TECHNOLOGIES } from '../catalog/accessTechnologies.js';
import { getSlicePlanView, describeLinkLayerMarking } from '../catalog/slicePlan.js';
import { getUtilizationColor } from '../visualization/linkAppearance.js';
import { tr } from '../../i18n/language.js';

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const DISCIPLINE_LABELS = { fifo: tr('Cola FIFO compartida', 'Shared FIFO queue'), priority: tr('Prioridad estricta (sin reserva)', 'Strict priority (no reservation)'), reservation: tr('Reserva por slice', 'Per-slice reservation') };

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

// 5G chain UE → gNB (RAN, PRB shares) → TN (N3) → UPF (edge or central) with live per-slice use
function buildFiveGDiagram(accessNode, accessSnapshot, slices) {
  const svg = createSvgElement('svg', { viewBox: `0 0 320 ${78 + slices.length * 34}`, class: 'fiveg-diagram', role: 'img', 'aria-label': tr('Cadena 5G: RAN, red de transporte y núcleo', '5G chain: RAN, transport network and core') });
  const boxes = [
    { x: 4, label: 'UE', sublabel: 'terminal' },
    { x: 72, label: 'gNB', sublabel: 'RAN' },
    { x: 172, label: 'TN', sublabel: `N3 · ${accessNode.fiveG.transportLatencyMs} ms` },
    { x: 246, label: 'UPF', sublabel: 'CN' }
  ];
  for (const box of boxes) {
    svg.appendChild(createSvgElement('rect', { x: box.x, y: 8, width: box.label === 'gNB' ? 84 : 66, height: 36, rx: 6, class: 'fiveg-box' }));
    const centerX = box.x + (box.label === 'gNB' ? 42 : 33);
    svg.appendChild(createSvgElement('text', { x: centerX, y: 24, class: 'fiveg-box-title', 'text-anchor': 'middle' }, box.label));
    svg.appendChild(createSvgElement('text', { x: centerX, y: 38, class: 'fiveg-box-subtitle', 'text-anchor': 'middle' }, box.sublabel));
  }
  svg.appendChild(createSvgElement('text', { x: 4, y: 64, class: 'fiveg-section' }, tr('Cuota de PRB y uso por slice', 'PRB share and use per slice')));
  slices.forEach((slice, sliceIndex) => {
    const y = 74 + sliceIndex * 34;
    const share = accessNode.fiveG.prbSharePercentBySlice[slice.id] ?? '—';
    const sliceResult = accessSnapshot && accessSnapshot.bySlice[slice.id];
    const usage = sliceResult && sliceResult.serviceRateMbps > 0 ? Math.min(1.2, sliceResult.demandMbps / sliceResult.serviceRateMbps) : 0;
    const placement = accessSnapshot && accessSnapshot.effectiveUpfPlacementBySlice ? accessSnapshot.effectiveUpfPlacementBySlice[slice.id] : '';
    const requestedPlacement = accessNode.fiveG.upfPlacementBySlice[slice.id];
    svg.appendChild(createSvgElement('text', { x: 4, y: y + 11, class: 'fiveg-slice-label', fill: slice.color }, `${slice.label} · ${share} %`));
    svg.appendChild(createSvgElement('rect', { x: 96, y, width: 140, height: 14, rx: 3, class: 'fiveg-bar-track' }));
    svg.appendChild(createSvgElement('rect', { x: 96, y, width: Math.min(140, (140 * usage) / 1.2), height: 14, rx: 3, fill: getUtilizationColor(usage) }));
    const placementText = placement === 'edge' ? tr('UPF borde', 'Edge UPF') : requestedPlacement === 'edge' ? tr('borde pendiente', 'edge pending') : 'UPF central';
    svg.appendChild(createSvgElement('text', { x: 244, y: y + 11, class: 'fiveg-placement' }, placementText));
  });
  return svg;
}

export class AccessDetailPanel {
  constructor(containerElement) {
    this.containerElement = containerElement;
  }

  render(accessNode, accessSnapshot, slicePlan) {
    const slices = getSlicePlanView(slicePlan).slices;
    this.containerElement.replaceChildren();
    if (!accessNode) {
      return;
    }
    const technology = ACCESS_TECHNOLOGIES[accessNode.accessTechnology];
    const header = document.createElement('p');
    header.className = 'access-detail-header';
    header.innerHTML = '<strong></strong><span></span>';
    header.querySelector('strong').textContent = technology.fullName;
    header.querySelector('span').textContent = ` · ${accessSnapshot ? DISCIPLINE_LABELS[accessSnapshot.discipline] : ''}`;
    const note = document.createElement('p');
    note.className = 'panel-hint';
    note.textContent = technology.isolationNote;
    this.containerElement.append(header, note);

    if (accessNode.fiveG) {
      this.containerElement.appendChild(buildFiveGDiagram(accessNode, accessSnapshot, slices));
      return;
    }
    const list = document.createElement('ul');
    list.className = 'access-marking-list';
    for (const slice of slices) {
      const sliceResult = accessSnapshot && accessSnapshot.bySlice[slice.id];
      const item = document.createElement('li');
      const swatch = document.createElement('span');
      swatch.className = 'legend-swatch';
      swatch.style.backgroundColor = slice.color;
      const usageText = sliceResult ? ` · ${sliceResult.demandMbps.toFixed(0)} Mbps` : '';
      item.append(swatch, `${slice.label}: ${describeLinkLayerMarking(technology, slice)}${usageText}`);
      list.appendChild(item);
    }
    this.containerElement.appendChild(list);
  }
}
