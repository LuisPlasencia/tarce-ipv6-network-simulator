import { EDITOR_TOOLS } from './editorTools.js';
import { tr } from '../i18n/language.js';

const TOOL_HINTS = {
  [EDITOR_TOOLS.SELECT]: tr('Haz clic en un nodo o enlace para editarlo. Arrastra los nodos para moverlos.', 'Click a node or link to edit it. Drag nodes to move them.'),
  [EDITOR_TOOLS.ADD_ROUTER]: tr('Haz clic en un hueco de la red para colocar el router.', 'Click an empty spot in the network to place the router.'),
  [EDITOR_TOOLS.ADD_ACCESS]: tr('Haz clic en un hueco de la red para colocar la red de acceso.', 'Click an empty spot in the network to place the access network.'),
  [EDITOR_TOOLS.ADD_SERVER]: tr('Haz clic en un hueco de la red para colocar el servidor.', 'Click an empty spot in the network to place the server.'),
  [EDITOR_TOOLS.ADD_LINK]: tr('Haz clic en el nodo de origen y después en el de destino.', 'Click the source node and then the destination node.')
};

export class EditorToolbar {
  constructor({ elements, onToolSelected, onDelete, onLoadPreset, onImportFile, onExport, onApply }) {
    this.elements = elements;
    this.toolButtons = [...elements.toolContainer.querySelectorAll('[data-tool]')];

    for (const toolButton of this.toolButtons) {
      toolButton.addEventListener('click', () => onToolSelected(toolButton.dataset.tool));
    }
    elements.deleteButton.addEventListener('click', onDelete);
    elements.loadPresetButton.addEventListener('click', () => onLoadPreset(elements.presetSelect.value));
    elements.exportButton.addEventListener('click', onExport);
    elements.applyButton.addEventListener('click', onApply);
    elements.importInput.addEventListener('change', () => {
      const [file] = elements.importInput.files;
      if (file) {
        onImportFile(file);
      }
      elements.importInput.value = '';
    });
  }

  setPresets(topologySummaries, selectedPresetId) {
    this.elements.presetSelect.replaceChildren(
      ...topologySummaries.map((summary) => new Option(summary.name, summary.id, false, summary.id === selectedPresetId))
    );
  }

  showToolState({ activeTool, pendingLinkSourceLabel }) {
    for (const toolButton of this.toolButtons) {
      toolButton.setAttribute('aria-pressed', String(toolButton.dataset.tool === activeTool));
    }
    this.elements.toolHint.textContent = pendingLinkSourceLabel
      ? tr(`Origen: ${pendingLinkSourceLabel}. Haz clic en el nodo de destino (Esc para cancelar).`, `Source: ${pendingLinkSourceLabel}. Click the destination node (Esc to cancel).`)
      : TOOL_HINTS[activeTool];
  }

  setDeleteEnabled(isEnabled) {
    this.elements.deleteButton.disabled = !isEnabled;
  }

  setApplyEnabled(isEnabled) {
    this.elements.applyButton.disabled = !isEnabled;
  }
}
