import { encodeDeployments, decodeDeployments } from '../orchestration/manifestCodec.js';
import { createElement } from './domElements.js';
import { tr } from '../../i18n/language.js';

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
      this.statusElement.textContent = tr('Cambios sin aplicar.', 'Changes not applied.');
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
    this.textArea.value = declaredDeployments.length > 0 ? encodeDeployments(declaredDeployments) : tr('# No hay despliegues declarados. Escribe aquí un Deployment.\n', '# There are no declared deployments. Write a Deployment here.\n');
    this.errorList.replaceChildren();
    this.statusElement.textContent = tr('Manifiestos del estado declarado.', 'Manifests of the declared state.');
  }

  apply() {
    const { deployments, errors } = decodeDeployments(this.textArea.value, { routerIds: this.routerIds });
    this.errorList.replaceChildren(...errors.map((error) => createElement('li', 'validation-item validation-error', error.message)));
    if (errors.length > 0) {
      this.statusElement.textContent = tr(`No se aplica: ${errors.length} error(es).`, `Not applied: ${errors.length} error(s).`);
      return;
    }
    this.isDirty = false;
    this.onApply(deployments);
    this.statusElement.textContent = tr(`Aplicado: ${deployments.length} Deployment(s). Los que ya no aparecen se borran.`, `Applied: ${deployments.length} Deployment(s). Those that no longer appear are deleted.`);
  }
}
