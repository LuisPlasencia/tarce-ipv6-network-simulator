import { encodeDeployments, decodeDeployments } from '../orchestration/manifestCodec.js';
import { createElement } from './domElements.js';

// YAML view of the declared deployments: edit the Kubernetes manifests and apply them (kubectl apply)
export class ManifestEditor {
  constructor({ textArea, applyButton, reloadButton, errorList, statusElement, onApply }) {
    this.textArea = textArea;
    this.errorList = errorList;
    this.statusElement = statusElement;
    this.onApply = onApply;
    this.routerIds = [];
    this.isDirty = false;
    this.lastDeclared = [];
    textArea.addEventListener('input', () => {
      this.isDirty = true;
      this.statusElement.textContent = 'Cambios sin aplicar.';
    });
    applyButton.addEventListener('click', () => this.apply());
    reloadButton.addEventListener('click', () => {
      this.isDirty = false;
      this.showDeclared(this.lastDeclared);
    });
  }

  setRouterIds(routerIds) {
    this.routerIds = routerIds;
  }

  showDeclared(declaredDeployments) {
    this.lastDeclared = declaredDeployments;
    if (this.isDirty) {
      return;
    }
    this.textArea.value = declaredDeployments.length > 0 ? encodeDeployments(declaredDeployments) : '# No hay despliegues declarados. Escribe aquí un Deployment.\n';
    this.errorList.replaceChildren();
    this.statusElement.textContent = 'Manifiestos del estado declarado.';
  }

  apply() {
    const { deployments, errors } = decodeDeployments(this.textArea.value, { routerIds: this.routerIds });
    this.errorList.replaceChildren(...errors.map((error) => createElement('li', 'validation-item validation-error', error.message)));
    if (errors.length > 0) {
      this.statusElement.textContent = `No se aplica: ${errors.length} error(es).`;
      return;
    }
    this.isDirty = false;
    this.onApply(deployments);
    this.statusElement.textContent = `Aplicado: ${deployments.length} Deployment(s). Los que ya no aparecen se borran.`;
  }
}
