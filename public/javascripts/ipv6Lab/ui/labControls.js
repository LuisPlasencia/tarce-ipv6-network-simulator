import { SLICING_MODES } from '../catalog/labSettings.js';
import { DECIMAL_SEPARATOR, tr } from '../../i18n/language.js';

const SETTING_CHECKBOXES = [
  { key: 'flexAlgoEnabled', label: tr('SRv6 Flex-Algo para baja latencia', 'SRv6 Flex-Algo for low latency'), hint: tr('Las slices de baja latencia siguen la ruta de mínimo retardo con una lista de segmentos.', 'Low-latency slices follow the lowest-delay route with a segment list.') },
  { key: 'hopByHopSliceOption', label: tr('ID de slice en Hop-by-Hop', 'Slice ID in Hop-by-Hop'), hint: tr('Cada router lee el slice en la cabecera de extensión IPv6.', 'Each router reads the slice in the IPv6 extension header.') },
  { key: 'zeroTouchEnabled', label: tr('Agentes zero-touch', 'Zero-touch agents'), hint: tr('Los agentes GenIA observan, deciden y reconfiguran solos.', 'The GenAI agents observe, decide and reconfigure on their own.') },
  { key: 'agentErrorsEnabled', label: tr('Agentes que se equivocan', 'Agents that make mistakes'), hint: tr('A veces eligen mal; los guardrails lo detectan y revierten.', 'Sometimes they choose badly; the guardrails detect it and roll it back.') },
  { key: 'containerFailuresEnabled', label: tr('Fallos de contenedores', 'Container failures'), hint: tr('Los contenedores pueden caerse; Kubernetes los reinicia.', 'Containers can crash; Kubernetes restarts them.') }
];

export const TRAFFIC_SCENARIOS = [
  { id: 'video-peak', label: tr('Pico de vídeo', 'Video peak'), multiplierByType: { video: 2.5 } },
  { id: 'iot-burst', label: tr('Ráfaga IoT', 'IoT burst'), multiplierByType: { iot: 5 } },
  { id: 'mass-conference', label: tr('Videoconferencia masiva', 'Mass video call'), multiplierByType: { voice: 4 } }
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
    restoreButton.textContent = tr('Tráfico inicial', 'Initial traffic');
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
    return `x${Number(value).toFixed(1).replace('.', DECIMAL_SEPARATOR)}`;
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
    this.elements.playPauseButton.textContent = isRunning ? tr('Pausar', 'Pause') : tr('Iniciar', 'Start');
  }
}
