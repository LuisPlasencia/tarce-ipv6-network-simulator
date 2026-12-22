import { MICROSERVICES, DEPLOYABLE_IMAGE_IDS } from '../catalog/microserviceCatalog.js';
import { createElement, createSelect } from './domElements.js';
import { tr } from '../../i18n/language.js';

const SUGGESTED_IMAGE_ID = 'video-cache';

// What to deploy next and where
export class DeploymentLauncher {
  constructor(containerElement) {
    this.imageSelect = createSelect(DEPLOYABLE_IMAGE_IDS.map((imageId) => ({ value: imageId, label: MICROSERVICES[imageId].label })), SUGGESTED_IMAGE_ID);
    this.imageSelect.setAttribute('aria-label', tr('Aplicación', 'Application'));
    this.routerSelect = createSelect([]);
    this.routerSelect.setAttribute('aria-label', 'Router');
    this.purpose = createElement('p', 'panel-hint');
    this.imageSelect.addEventListener('change', () => this.renderPurpose());
    const row = createElement('div', 'launcher-row');
    row.append(createElement('strong', null, tr('Desplegar', 'Deploy')), this.imageSelect, createElement('span', null, tr('en', 'on')), this.routerSelect);
    containerElement.replaceChildren(row, this.purpose);
    this.renderPurpose();
  }

  renderPurpose() {
    this.purpose.textContent = MICROSERVICES[this.imageSelect.value].purpose;
  }

  setRouters(routers) {
    const chosenRouterId = this.routerSelect.value;
    this.routerSelect.replaceChildren(...createSelect(routers.map((router) => ({ value: router.id, label: router.label }))).children);
    this.routerSelect.value = (routers.find((router) => router.id === chosenRouterId) ?? routers[0])?.id ?? '';
  }

  get choice() {
    return { imageId: this.imageSelect.value, nodeId: this.routerSelect.value };
  }
}
