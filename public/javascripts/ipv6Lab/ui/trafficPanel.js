import { TRAFFIC_TYPES } from '../catalog/trafficTypes.js';
import { getSlicePlanView } from '../catalog/slicePlan.js';
import { AccessDetailPanel } from './accessDetailPanel.js';
import { tr } from '../../i18n/language.js';

const SLIDER_RANGE_FACTOR = 1.5;
const MINIMUM_SLIDER_MAXIMUM_MBPS = 20;

// Live offered traffic per access network, access details and link failures
export class TrafficPanel {
  constructor({ elements, onDemandChange, onLinkStateChange }) {
    this.elements = elements;
    this.onDemandChange = onDemandChange;
    this.definition = null;
    this.failedLinkIds = new Set();
    this.accessDetailPanel = new AccessDetailPanel(elements.accessDetailContainer);
    this.latestAccessSnapshots = {};
    this.slicePlan = null;
    this.planSignature = '';

    elements.accessSelect.addEventListener('change', () => this.renderDemandSliders());
    elements.linkToggleButton.addEventListener('click', () => {
      const linkId = elements.linkSelect.value;
      if (linkId) {
        onLinkStateChange(linkId, this.failedLinkIds.has(linkId));
      }
    });
    elements.linkSelect.addEventListener('change', () => this.renderLinkControls());
  }

  setDefinition(definition) {
    const previousAccessId = this.elements.accessSelect.value;
    this.definition = definition;
    const accessNodes = definition.nodes.filter((node) => node.type === 'access');
    this.elements.accessSelect.replaceChildren(
      ...accessNodes.map((node) => new Option(node.label, node.id, false, node.id === previousAccessId))
    );
    const routerLinks = definition.links.filter((link) =>
      [link.source, link.target].every((nodeId) => definition.nodes.find((node) => node.id === nodeId).type === 'router')
    );
    const previousLinkId = this.elements.linkSelect.value;
    this.elements.linkSelect.replaceChildren(
      ...routerLinks.map((link) => new Option(`${link.source} ↔ ${link.target}`, link.id, false, link.id === previousLinkId))
    );
    this.renderDemandSliders();
    this.renderLinkControls();
  }

  markLinkState(linkId, isUp) {
    if (isUp) {
      this.failedLinkIds.delete(linkId);
    } else {
      this.failedLinkIds.add(linkId);
    }
    this.renderLinkControls();
  }

  resetLinkFailures() {
    this.failedLinkIds.clear();
    this.renderLinkControls();
  }

  // Slice names and colours next to each traffic type follow the current slice plan
  setSlicePlan(slicePlan) {
    const signature = JSON.stringify(slicePlan);
    if (signature === this.planSignature) {
      return;
    }
    this.planSignature = signature;
    this.slicePlan = slicePlan;
    this.renderDemandSliders();
  }

  getSelectedAccess() {
    return this.definition ? this.definition.nodes.find((node) => node.id === this.elements.accessSelect.value) || null : null;
  }

  renderDemandSliders() {
    const accessNode = this.getSelectedAccess();
    this.elements.demandContainer.replaceChildren();
    if (!accessNode) {
      return;
    }
    const planView = getSlicePlanView(this.slicePlan);
    for (const trafficType of TRAFFIC_TYPES) {
      const slice = planView.getSlice(planView.getTrafficSliceId(trafficType.id));
      const row = document.createElement('label');
      row.className = 'population-control';
      const swatch = document.createElement('span');
      swatch.className = 'legend-swatch';
      swatch.style.backgroundColor = slice.color;
      const name = document.createElement('span');
      name.className = 'population-name';
      name.textContent = `${trafficType.label} (${slice.label})`;
      const output = document.createElement('output');
      const input = document.createElement('input');
      input.type = 'range';
      input.min = '0';
      input.max = String(Math.max(MINIMUM_SLIDER_MAXIMUM_MBPS, Math.round(accessNode.capacityMbps * SLIDER_RANGE_FACTOR)));
      input.step = '1';
      input.value = String(accessNode.demandMbpsByType[trafficType.id]);
      output.textContent = `${input.value} Mbps`;
      input.addEventListener('input', () => {
        output.textContent = `${input.value} Mbps`;
        this.onDemandChange(accessNode.id, trafficType.id, Number(input.value));
      });
      row.append(swatch, name, output, input);
      this.elements.demandContainer.appendChild(row);
    }
    this.accessDetailPanel.render(accessNode, this.latestAccessSnapshots[accessNode.id], this.slicePlan);
  }

  showAccessSnapshots(accessSnapshots) {
    this.latestAccessSnapshots = accessSnapshots;
    this.accessDetailPanel.render(this.getSelectedAccess(), accessSnapshots[this.elements.accessSelect.value], this.slicePlan);
  }

  renderLinkControls() {
    const linkId = this.elements.linkSelect.value;
    const isFailed = this.failedLinkIds.has(linkId);
    this.elements.linkToggleButton.textContent = isFailed ? tr('Restaurar enlace', 'Restore link') : tr('Cortar enlace', 'Cut link');
    this.elements.linkToggleButton.classList.toggle('tool-button-danger', !isFailed);
    this.elements.failedLinksText.textContent =
      this.failedLinkIds.size > 0 ? tr(`Enlaces caídos: ${[...this.failedLinkIds].join(', ')}`, `Links down: ${[...this.failedLinkIds].join(', ')}`) : tr('Todos los enlaces están activos.', 'All links are up.');
  }
}
