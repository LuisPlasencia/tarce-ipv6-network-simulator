import { MICROSERVICES, DEPLOYABLE_IMAGE_IDS, createDefaultImageParameters } from '../catalog/microserviceCatalog.js';
import { MAXIMUM_DECLARED_REPLICAS } from '../orchestration/manifestCodec.js';
import { createElement, createSelect, createNumberInput, createLabeledField, clampNumber } from './domElements.js';

const RESOURCE_LIMITS = {
  cpuMillicores: { minimum: 100, maximum: 8000, step: 100 },
  memoryMiB: { minimum: 128, maximum: 16384, step: 128 }
};

function suggestDeploymentName(imageId, nodeId, existingNames) {
  const baseName = `${imageId}-${nodeId.toLowerCase()}`;
  let candidate = baseName;
  let suffix = 2;
  while (existingNames.has(candidate)) {
    candidate = `${baseName}-${suffix}`;
    suffix += 1;
  }
  return candidate;
}

// Deploy by hand: a form for one Deployment (image, router, replicas, resources, image parameters) and the list
// of declared deployments with their live state. Every change is passed on as the full declared list
export class DeploymentManager {
  constructor({ formContainer, listContainer, onChange }) {
    this.formContainer = formContainer;
    this.listContainer = listContainer;
    this.onChange = onChange;
    this.routers = [];
    this.declaredDeployments = [];
    this.liveDeploymentsByName = new Map();
    this.editingName = null;
  }

  setRouters(routers) {
    this.routers = routers;
    this.renderForm(null);
  }

  showDeclared(declaredDeployments) {
    this.declaredDeployments = structuredClone(declaredDeployments);
    this.renderList();
  }

  updateLiveState(clusterSnapshot) {
    this.liveDeploymentsByName = new Map((clusterSnapshot ? clusterSnapshot.deployments : []).map((deployment) => [deployment.name, deployment]));
    this.renderList();
  }

  renderForm(deploymentToEdit) {
    this.editingName = deploymentToEdit ? deploymentToEdit.name : null;
    if (this.routers.length === 0) {
      this.formContainer.replaceChildren(createElement('p', 'panel-hint', 'Esta red no tiene routers donde desplegar.'));
      return;
    }
    const draft = deploymentToEdit
      ? structuredClone(deploymentToEdit)
      : { imageId: DEPLOYABLE_IMAGE_IDS[0], nodeId: this.routers[0].id, replicas: 1, parameters: createDefaultImageParameters(DEPLOYABLE_IMAGE_IDS[0]) };
    const imageSelect = createSelect(DEPLOYABLE_IMAGE_IDS.map((imageId) => ({ value: imageId, label: `${MICROSERVICES[imageId].label} (${MICROSERVICES[imageId].image})` })), draft.imageId);
    const routerSelect = createSelect(this.routers.map((router) => ({ value: router.id, label: router.label })), draft.nodeId);
    const replicasInput = createNumberInput(draft.replicas, { minimum: 0, maximum: MAXIMUM_DECLARED_REPLICAS, step: 1 });
    const cpuInput = createNumberInput(draft.cpuMillicores ?? MICROSERVICES[draft.imageId].cpuMillicores, RESOURCE_LIMITS.cpuMillicores);
    const memoryInput = createNumberInput(draft.memoryMiB ?? MICROSERVICES[draft.imageId].memoryMiB, RESOURCE_LIMITS.memoryMiB);
    const parametersContainer = createElement('div', 'plan-grid');
    const parameterInputsById = {};
    const renderParameters = () => {
      const image = MICROSERVICES[imageSelect.value];
      parametersContainer.replaceChildren(
        ...image.parameters.map((parameter) => {
          const input = createNumberInput(draft.parameters?.[parameter.id] ?? parameter.defaultValue, parameter);
          parameterInputsById[parameter.id] = input;
          return createLabeledField(`${parameter.label} (${parameter.environmentVariable})`, input, parameter.description);
        })
      );
      if (image.parameters.length === 0) {
        parametersContainer.appendChild(createElement('p', 'panel-hint', 'Esta imagen no tiene parámetros.'));
      }
    };
    imageSelect.addEventListener('change', () => {
      const image = MICROSERVICES[imageSelect.value];
      draft.parameters = createDefaultImageParameters(imageSelect.value);
      cpuInput.value = String(image.cpuMillicores);
      memoryInput.value = String(image.memoryMiB);
      for (const key of Object.keys(parameterInputsById)) {
        delete parameterInputsById[key];
      }
      renderParameters();
    });
    renderParameters();

    const submitButton = createElement('button', 'button button-primary', this.editingName ? `Guardar ${this.editingName}` : 'Desplegar');
    submitButton.type = 'button';
    submitButton.addEventListener('click', () => {
      const image = MICROSERVICES[imageSelect.value];
      const parameters = Object.fromEntries(
        image.parameters.map((parameter) => [parameter.id, clampNumber(Number(parameterInputsById[parameter.id].value), parameter.minimum, parameter.maximum)])
      );
      const existingNames = new Set(this.declaredDeployments.map((deployment) => deployment.name).filter((name) => name !== this.editingName));
      const deployment = {
        name: this.editingName || suggestDeploymentName(imageSelect.value, routerSelect.value, existingNames),
        imageId: imageSelect.value,
        nodeId: routerSelect.value,
        replicas: clampNumber(Math.round(Number(replicasInput.value)), 0, MAXIMUM_DECLARED_REPLICAS),
        cpuMillicores: clampNumber(Math.round(Number(cpuInput.value)), RESOURCE_LIMITS.cpuMillicores.minimum, RESOURCE_LIMITS.cpuMillicores.maximum),
        memoryMiB: clampNumber(Math.round(Number(memoryInput.value)), RESOURCE_LIMITS.memoryMiB.minimum, RESOURCE_LIMITS.memoryMiB.maximum),
        parameters
      };
      const others = this.declaredDeployments.filter((candidate) => candidate.name !== this.editingName);
      this.declaredDeployments = this.editingName
        ? this.declaredDeployments.map((candidate) => (candidate.name === this.editingName ? deployment : candidate))
        : [...others, deployment];
      this.onChange(structuredClone(this.declaredDeployments));
      this.renderForm(null);
      this.renderList();
    });
    const actions = createElement('div', 'plan-actions');
    actions.appendChild(submitButton);
    if (this.editingName) {
      const cancelButton = createElement('button', 'button', 'Cancelar');
      cancelButton.type = 'button';
      cancelButton.addEventListener('click', () => this.renderForm(null));
      actions.appendChild(cancelButton);
    }
    const resourcesGrid = createElement('div', 'plan-grid');
    resourcesGrid.append(
      createLabeledField('Imagen', imageSelect),
      createLabeledField('Router (nodeName)', routerSelect),
      createLabeledField('Réplicas', replicasInput, 'Cada réplica atiende tráfico por su cuenta.'),
      createLabeledField('CPU pedida (milicores)', cpuInput),
      createLabeledField('Memoria pedida (MiB)', memoryInput)
    );
    this.formContainer.replaceChildren(
      createElement('h3', 'panel-subtitle', this.editingName ? `Editar ${this.editingName}` : 'Nuevo despliegue'),
      resourcesGrid,
      createElement('h4', 'panel-subtitle', 'Parámetros de la imagen (variables de entorno)'),
      parametersContainer,
      actions
    );
  }

  describeLiveState(deployment) {
    const live = this.liveDeploymentsByName.get(deployment.name);
    if (!live) {
      return 'Aún no aplicado';
    }
    const pending = live.pendingReplicas > 0 ? ` · ${live.pendingReplicas} pendiente(s) por falta de recursos` : '';
    return `${live.readyReplicas}/${deployment.replicas} réplicas listas${pending}`;
  }

  renderList() {
    if (this.declaredDeployments.length === 0) {
      this.listContainer.replaceChildren(createElement('p', 'panel-hint', 'No hay despliegues declarados.'));
      return;
    }
    this.listContainer.replaceChildren(
      ...this.declaredDeployments.map((deployment) => {
        const image = MICROSERVICES[deployment.imageId];
        const router = this.routers.find((candidate) => candidate.id === deployment.nodeId);
        const card = createElement('article', 'deployment-card');
        card.style.setProperty('--pod-color', image.color);
        const parameterText = image.parameters.map((parameter) => `${parameter.environmentVariable}=${deployment.parameters?.[parameter.id] ?? parameter.defaultValue}`).join(' ');
        card.append(
          createElement('strong', '', deployment.name),
          createElement('span', '', `${image.label} en ${router ? router.label : deployment.nodeId}`),
          createElement('span', 'panel-hint', `${deployment.cpuMillicores ?? image.cpuMillicores} m CPU · ${deployment.memoryMiB ?? image.memoryMiB} MiB por réplica${parameterText ? ` · ${parameterText}` : ''}`),
          createElement('span', 'deployment-status', this.describeLiveState(deployment))
        );
        const actions = createElement('div', 'plan-actions');
        const buttons = [
          ['−', 'Quitar una réplica', () => this.changeReplicas(deployment.name, -1)],
          ['+', 'Añadir una réplica', () => this.changeReplicas(deployment.name, 1)],
          ['Editar', 'Editar el despliegue', () => this.renderForm(deployment)],
          ['Borrar', 'Borrar el despliegue', () => this.removeDeployment(deployment.name)]
        ];
        for (const [text, title, handler] of buttons) {
          const button = createElement('button', text === 'Borrar' ? 'tool-button tool-button-danger' : 'tool-button', text);
          button.type = 'button';
          button.title = title;
          button.addEventListener('click', handler);
          actions.appendChild(button);
        }
        card.appendChild(actions);
        return card;
      })
    );
  }

  changeReplicas(name, delta) {
    this.declaredDeployments = this.declaredDeployments.map((deployment) =>
      deployment.name === name ? { ...deployment, replicas: clampNumber(deployment.replicas + delta, 0, MAXIMUM_DECLARED_REPLICAS) } : deployment
    );
    this.onChange(structuredClone(this.declaredDeployments));
    this.renderList();
  }

  removeDeployment(name) {
    this.declaredDeployments = this.declaredDeployments.filter((deployment) => deployment.name !== name);
    if (this.editingName === name) {
      this.renderForm(null);
    }
    this.onChange(structuredClone(this.declaredDeployments));
    this.renderList();
  }
}
