import { SlicePlanEditor } from '../ui/slicePlanEditor.js';
import { RouterConfigurationPanel } from '../ui/routerConfigurationPanel.js';

// Side tab "Slices": the slice plan editor and the configuration it becomes on each router
export class SlicesTab {
  constructor({ elements, onApply }) {
    this.planEditor = new SlicePlanEditor({
      container: elements.planContainer,
      validationList: elements.validationList,
      applyButton: elements.applyButton,
      discardButton: elements.discardButton,
      resetButton: elements.resetButton,
      statusElement: elements.statusElement,
      onApply
    });
    this.routerConfiguration = new RouterConfigurationPanel({
      routerSelect: elements.routerSelect,
      outputElement: elements.routerOutput,
      noteElement: elements.routerNote
    });
  }

  setDefinition(definition) {
    this.routerConfiguration.setDefinition(definition);
  }

  showSettings(settings) {
    this.planEditor.showSettings(settings);
    this.routerConfiguration.update({ settings, isControllerManaged: settings.capabilities.controlPlane });
  }
}
