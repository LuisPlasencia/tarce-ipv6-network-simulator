import { SELECTION_KINDS } from './topologyEditorController.js';
import { tr } from '../i18n/language.js';

const EMPTY_SELECTION_HINT = tr('Selecciona un nodo o un enlace para ver y editar sus propiedades.', 'Select a node or a link to view and edit its properties.');

// Shows the form of the selected element; which fields exist is decided by the injected field builder
export class PropertiesPanel {
  constructor(containerElement, topologyDocument, propertyFields) {
    this.containerElement = containerElement;
    this.topologyDocument = topologyDocument;
    this.propertyFields = propertyFields;
    this.selection = null;
  }

  show(selection) {
    this.selection = selection;
    this.containerElement.replaceChildren();
    const fields = this.buildFields(selection);
    if (fields.length === 0) {
      const hint = document.createElement('p');
      hint.className = 'panel-hint';
      hint.textContent = EMPTY_SELECTION_HINT;
      this.containerElement.appendChild(hint);
      return;
    }
    this.containerElement.append(...fields);
  }

  buildFields(selection) {
    if (!selection) {
      return [];
    }
    const context = {
      getNode: (nodeId) => this.topologyDocument.getNode(nodeId),
      refresh: () => this.show(this.selection)
    };
    if (selection.kind === SELECTION_KINDS.LINK) {
      const link = this.topologyDocument.getLink(selection.id);
      return link
        ? this.propertyFields.buildLinkFields(link, {
            ...context,
            updateLink: (changes) => this.topologyDocument.updateLink(link.id, changes)
          })
        : [];
    }
    const node = this.topologyDocument.getNode(selection.id);
    return node
      ? this.propertyFields.buildNodeFields(node, {
          ...context,
          updateNode: (changes) => this.topologyDocument.updateNode(node.id, changes)
        })
      : [];
  }
}
