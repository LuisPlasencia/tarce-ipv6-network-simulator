import { SLICING_MODES } from '../catalog/labSettings.js';

const SETTING_CHECKBOXES = [
  { key: 'flexAlgoEnabled', label: 'SRv6 Flex-Algo para baja latencia', hint: 'Las slices de baja latencia siguen la ruta de mínimo retardo con una lista de segmentos.' },
  { key: 'hopByHopSliceOption', label: 'ID de slice en Hop-by-Hop', hint: 'Cada router lee el slice en la cabecera de extensión IPv6.' },
  { key: 'zeroTouchEnabled', label: 'Agentes zero-touch', hint: 'Los agentes GenIA observan, deciden y reconfiguran solos.' },
  { key: 'agentErrorsEnabled', label: 'Agentes que se equivocan', hint: 'A veces eligen mal; los guardrails lo detectan y revierten.' },
  { key: 'containerFailuresEnabled', label: 'Fallos de contenedores', hint: 'Los contenedores pueden caerse; Kubernetes los reinicia.' }
];

export const TRAFFIC_SCENARIOS = [
  { id: 'video-peak', label: 'Pico de vídeo', multiplierByType: { video: 2.5 } },
  { id: 'iot-burst', label: 'Ráfaga IoT', multiplierByType: { iot: 5 } },
  { id: 'mass-conference', label: 'Videoconferencia masiva', multiplierByType: { voice: 4 } }
];

// Playback, slicing mode, feature switches, global load and traffic scenarios of the IPv6 lab
export class LabControls {
  constructor({ elements, onPlayToggle, onReset, onSpeedChange, onSettingsChange, onScenario, onRestoreTraffic }) {
    this.elements = elements;
    this.modeInputsByValue = {};
    this.checkboxesByKey = {};
    this.optionLabelsByKey = {};

    elements.playPauseButton.addEventListener('click', onPlayToggle);
    elements.resetButton.addEventListener('click', onReset);
    elements.speedSelect.addEventListener('change', () => onSpeedChange(this.getSpeed()));

    for (const [modeId, mode] of Object.entries(SLICING_MODES)) {
      const label = document.createElement('label');
      label.className = 'choice-option';
      const input = document.createElement('input');
      input.type = 'radio';
      input.name = 'slicing-mode';
      input.value = modeId;
      input.addEventListener('change', () => onSettingsChange({ slicingMode: modeId }));
      const text = document.createElement('span');
      text.innerHTML = '<strong></strong><small></small>';
      text.querySelector('strong').textContent = mode.label;
      text.querySelector('small').textContent = mode.description;
      label.append(input, text);
      elements.modeContainer.appendChild(label);
      this.modeInputsByValue[modeId] = input;
    }

    for (const checkboxDefinition of SETTING_CHECKBOXES) {
      const label = document.createElement('label');
      label.className = 'choice-option';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.addEventListener('change', () => onSettingsChange({ [checkboxDefinition.key]: input.checked }));
      const text = document.createElement('span');
      text.innerHTML = '<strong></strong><small></small>';
      text.querySelector('strong').textContent = checkboxDefinition.label;
      text.querySelector('small').textContent = checkboxDefinition.hint;
      label.append(input, text);
      elements.optionsContainer.appendChild(label);
      this.checkboxesByKey[checkboxDefinition.key] = input;
      this.optionLabelsByKey[checkboxDefinition.key] = label;
    }

    elements.loadInput.addEventListener('input', () => {
      elements.loadOutput.textContent = this.formatLoad(elements.loadInput.value);
    });
    elements.loadInput.addEventListener('change', () => onSettingsChange({ loadMultiplier: Number(elements.loadInput.value) }));

    for (const scenario of TRAFFIC_SCENARIOS) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'tool-button';
      button.textContent = scenario.label;
      button.addEventListener('click', () => onScenario(scenario));
      elements.scenarioContainer.appendChild(button);
    }
    const restoreButton = document.createElement('button');
    restoreButton.type = 'button';
    restoreButton.className = 'tool-button';
    restoreButton.textContent = 'Tráfico inicial';
    restoreButton.addEventListener('click', onRestoreTraffic);
    elements.scenarioContainer.appendChild(restoreButton);
  }

  // Each level only offers the switches it explains; with none, the whole group disappears
  setAvailableOptions(optionKeys) {
    for (const [key, label] of Object.entries(this.optionLabelsByKey)) {
      label.hidden = !optionKeys.includes(key);
    }
    const group = this.elements.optionsContainer.closest('fieldset');
    if (group) {
      group.hidden = optionKeys.length === 0;
    }
  }

  formatLoad(value) {
    return `x${Number(value).toFixed(1).replace('.', ',')}`;
  }

  // Reflects settings that may have been changed by an agent
  showSettings(settings) {
    this.modeInputsByValue[settings.slicingMode].checked = true;
    for (const [key, input] of Object.entries(this.checkboxesByKey)) {
      input.checked = Boolean(settings[key]);
    }
    this.elements.loadInput.value = String(settings.loadMultiplier);
    this.elements.loadOutput.textContent = this.formatLoad(settings.loadMultiplier);
  }

  getSpeed() {
    return Number(this.elements.speedSelect.value);
  }

  setRunning(isRunning) {
    this.elements.playPauseButton.textContent = isRunning ? 'Pausar' : 'Iniciar';
  }
}
