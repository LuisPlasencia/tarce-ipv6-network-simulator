import { AGENT_RULES, AGENT_PARAMETER_GROUPS, AGENT_PARAMETERS, createDefaultAgentConfiguration, describeGuardrails } from '../catalog/agentConfiguration.js';
import { createElement, createNumberInput, clampNumber } from './domElements.js';
import { tr } from '../../i18n/language.js';

const AGENT_LABELS = { orchestration: tr('Agente de orquestación', 'Orchestration agent'), qos: tr('Agente de slicing y QoS', 'Slicing and QoS agent'), trafficEngineering: tr('Agente de encaminamiento', 'Routing agent') };

// Shows how the zero-touch agents are configured (which rules they may use and every threshold) and lets people change it
export class AgentConfigurationPanel {
  constructor({ rulesContainer, parametersContainer, guardrailsElement, resetButton, onChange }) {
    this.rulesContainer = rulesContainer;
    this.parametersContainer = parametersContainer;
    this.guardrailsElement = guardrailsElement;
    this.onChange = onChange;
    this.configuration = createDefaultAgentConfiguration();
    resetButton.addEventListener('click', () => {
      this.configuration = createDefaultAgentConfiguration();
      this.render();
      this.commit();
    });
  }

  showConfiguration(configuration) {
    const isEditing = this.parametersContainer.contains(document.activeElement);
    this.configuration = structuredClone(configuration);
    if (!isEditing) {
      this.render();
    }
  }

  commit() {
    this.guardrailsElement.textContent = `Guardrails: ${describeGuardrails(this.configuration)}.`;
    this.onChange(structuredClone(this.configuration));
  }

  render() {
    this.guardrailsElement.textContent = `Guardrails: ${describeGuardrails(this.configuration)}.`;
    const groups = Object.keys(AGENT_LABELS).map((agentId) => {
      const group = createElement('fieldset', 'agent-rule-group');
      group.appendChild(createElement('legend', '', AGENT_LABELS[agentId]));
      for (const rule of AGENT_RULES.filter((candidate) => candidate.agentId === agentId)) {
        const label = createElement('label', 'choice-option');
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.checked = this.configuration.enabledRuleIds.includes(rule.id);
        input.addEventListener('change', () => {
          const enabledRuleIds = new Set(this.configuration.enabledRuleIds);
          if (input.checked) {
            enabledRuleIds.add(rule.id);
          } else {
            enabledRuleIds.delete(rule.id);
          }
          this.configuration.enabledRuleIds = AGENT_RULES.map((candidate) => candidate.id).filter((ruleId) => enabledRuleIds.has(ruleId));
          this.commit();
        });
        const text = createElement('span');
        text.append(createElement('strong', '', rule.label), createElement('small', '', rule.description));
        label.append(input, text);
        group.appendChild(label);
      }
      return group;
    });
    this.rulesContainer.replaceChildren(...groups);

    this.parametersContainer.replaceChildren(
      ...AGENT_PARAMETER_GROUPS.map((groupName) => {
        const group = createElement('fieldset', 'agent-parameter-group');
        group.appendChild(createElement('legend', '', groupName));
        for (const parameter of AGENT_PARAMETERS.filter((candidate) => candidate.group === groupName)) {
          group.appendChild(this.renderParameter(parameter));
        }
        return group;
      })
    );
  }

  renderParameter(parameter) {
    const row = createElement('div', 'agent-parameter');
    const range = document.createElement('input');
    range.type = 'range';
    range.min = String(parameter.minimum);
    range.max = String(parameter.maximum);
    range.step = String(parameter.step);
    const value = this.configuration.parameters[parameter.id];
    range.value = String(value);
    range.setAttribute('aria-label', parameter.label);
    const numberInput = createNumberInput(value, parameter);
    const defaultNote = createElement('small', 'plan-field-hint', tr(`${parameter.description} (por defecto ${parameter.defaultValue} ${parameter.unit})`, `${parameter.description} (default ${parameter.defaultValue} ${parameter.unit})`));
    const setValue = (rawValue) => {
      const clampedValue = clampNumber(Number(rawValue), parameter.minimum, parameter.maximum);
      if (!Number.isFinite(clampedValue)) {
        return;
      }
      range.value = String(clampedValue);
      numberInput.value = String(clampedValue);
      row.classList.toggle('is-changed', clampedValue !== parameter.defaultValue);
      this.configuration.parameters[parameter.id] = clampedValue;
      this.commit();
    };
    range.addEventListener('change', () => setValue(range.value));
    range.addEventListener('input', () => {
      numberInput.value = range.value;
    });
    numberInput.addEventListener('change', () => setValue(numberInput.value));
    row.classList.toggle('is-changed', value !== parameter.defaultValue);
    const header = createElement('div', 'agent-parameter-header');
    header.append(createElement('span', 'plan-field-label', parameter.label), numberInput, createElement('span', 'agent-parameter-unit', parameter.unit));
    row.append(header, range, defaultNote);
    return row;
  }
}
