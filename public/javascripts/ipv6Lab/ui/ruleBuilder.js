import { RULE_METRICS, RULE_COMPARATORS, RULE_ACTIONS, MAXIMUM_RULE_REPLICAS, RULE_ID_PREFIX, createRule } from '../catalog/orchestrationRuleCatalog.js';
import { MICROSERVICES, DEPLOYABLE_IMAGE_IDS } from '../catalog/microserviceCatalog.js';
import { TRAFFIC_TYPES } from '../catalog/trafficTypes.js';
import { createElement, createSelect, createNumberInput, clampNumber } from './domElements.js';
import { tr } from '../../i18n/language.js';

const MAXIMUM_RULES = 8;
const THRESHOLD_LIMITS = { minimum: 0, maximum: 10000, step: 1 };
const DURATION_LIMITS = { minimum: 0, maximum: 60, step: 1 };
const COOLDOWN_LIMITS = { minimum: 0, maximum: 120, step: 1 };

function createSentencePart(text) {
  return createElement('span', 'rule-word', text);
}

// Rules "IF metric comparator threshold FOR seconds THEN action" written as editable sentences, with their live state
export class RuleBuilder {
  constructor({ listContainer, addButton, eventsList, onChange }) {
    this.listContainer = listContainer;
    this.addButton = addButton;
    this.eventsList = eventsList;
    this.onChange = onChange;
    this.rules = [];
    this.context = { routers: [], links: [], slices: [] };
    this.stateElementsByRuleId = new Map();
    addButton.addEventListener('click', () => this.addRule());
  }

  setContext({ routers, links, slices }) {
    this.context = { routers, links, slices };
    this.render();
  }

  showRules(rules) {
    this.rules = structuredClone(rules);
    this.render();
  }

  commit() {
    this.onChange(structuredClone(this.rules));
  }

  addRule() {
    if (this.rules.length >= MAXIMUM_RULES || this.context.routers.length === 0) {
      return;
    }
    const usedNumbers = this.rules.map((rule) => Number(rule.id.replace(RULE_ID_PREFIX, ''))).filter(Number.isFinite);
    const ruleNumber = Math.max(0, ...usedNumbers) + 1;
    this.rules.push(createRule(ruleNumber, { nodeId: this.context.routers[0].id }));
    this.render();
    this.commit();
  }

  updateRule(ruleId, update) {
    this.rules = this.rules.map((rule) => (rule.id === ruleId ? update(structuredClone(rule)) : rule));
    this.render();
    this.commit();
  }

  buildSelectorControl(rule, parameter) {
    const { condition } = rule;
    const optionsByParameter = {
      trafficTypeId: TRAFFIC_TYPES.map((trafficType) => ({ value: trafficType.id, label: trafficType.label })),
      nodeId: this.context.routers.map((router) => ({ value: router.id, label: router.label })),
      linkId: this.context.links.map((link) => ({ value: link.id, label: link.label })),
      sliceId: this.context.slices.map((slice) => ({ value: slice.id, label: slice.label }))
    };
    const options = optionsByParameter[parameter];
    const select = createSelect(options, options.some((option) => option.value === condition[parameter]) ? condition[parameter] : undefined);
    if (condition[parameter] !== select.value) {
      condition[parameter] = select.value;
    }
    select.addEventListener('change', () =>
      this.updateRule(rule.id, (editable) => {
        editable.condition[parameter] = select.value;
        return editable;
      })
    );
    return select;
  }

  renderRule(rule) {
    const card = createElement('article', `rule-card${rule.isEnabled ? '' : ' is-disabled'}`);
    const header = createElement('header', 'rule-header');
    const enabledLabel = createElement('label', 'plan-checkbox');
    const enabledInput = document.createElement('input');
    enabledInput.type = 'checkbox';
    enabledInput.checked = rule.isEnabled;
    enabledInput.addEventListener('change', () => this.updateRule(rule.id, (editable) => ({ ...editable, isEnabled: enabledInput.checked })));
    enabledLabel.append(enabledInput, createElement('strong', '', rule.id));
    const deleteButton = createElement('button', 'tool-button tool-button-danger', tr('Borrar', 'Delete'));
    deleteButton.type = 'button';
    deleteButton.addEventListener('click', () => {
      this.rules = this.rules.filter((candidate) => candidate.id !== rule.id);
      this.render();
      this.commit();
    });
    header.append(enabledLabel, deleteButton);

    const condition = createElement('p', 'rule-sentence');
    const metricSelect = createSelect(Object.entries(RULE_METRICS).map(([value, metric]) => ({ value, label: metric.label })), rule.condition.metric);
    metricSelect.addEventListener('change', () => this.updateRule(rule.id, (editable) => ({ ...editable, condition: { ...editable.condition, metric: metricSelect.value } })));
    condition.append(createSentencePart(tr('SI', 'IF')), metricSelect);
    for (const parameter of RULE_METRICS[rule.condition.metric].parameters) {
      condition.appendChild(this.buildSelectorControl(rule, parameter));
    }
    const comparatorSelect = createSelect(Object.entries(RULE_COMPARATORS).map(([value, label]) => ({ value, label })), rule.condition.comparator);
    comparatorSelect.addEventListener('change', () => this.updateRule(rule.id, (editable) => ({ ...editable, condition: { ...editable.condition, comparator: comparatorSelect.value } })));
    const thresholdInput = createNumberInput(rule.condition.threshold, THRESHOLD_LIMITS);
    thresholdInput.addEventListener('change', () =>
      this.updateRule(rule.id, (editable) => ({ ...editable, condition: { ...editable.condition, threshold: clampNumber(Number(thresholdInput.value) || 0, THRESHOLD_LIMITS.minimum, THRESHOLD_LIMITS.maximum) } }))
    );
    const durationInput = createNumberInput(rule.condition.durationSeconds, DURATION_LIMITS);
    durationInput.addEventListener('change', () =>
      this.updateRule(rule.id, (editable) => ({ ...editable, condition: { ...editable.condition, durationSeconds: clampNumber(Number(durationInput.value) || 0, DURATION_LIMITS.minimum, DURATION_LIMITS.maximum) } }))
    );
    condition.append(comparatorSelect, thresholdInput, createSentencePart(RULE_METRICS[rule.condition.metric].unit), createSentencePart(tr('durante', 'for')), durationInput, createSentencePart('s'));

    const action = createElement('p', 'rule-sentence');
    const actionSelect = createSelect(Object.entries(RULE_ACTIONS).map(([value, definition]) => ({ value, label: definition.label })), rule.action.type);
    actionSelect.addEventListener('change', () => this.updateRule(rule.id, (editable) => ({ ...editable, action: { ...editable.action, type: actionSelect.value } })));
    const imageSelect = createSelect(DEPLOYABLE_IMAGE_IDS.map((imageId) => ({ value: imageId, label: MICROSERVICES[imageId].label })), rule.action.imageId);
    imageSelect.addEventListener('change', () => this.updateRule(rule.id, (editable) => ({ ...editable, action: { ...editable.action, imageId: imageSelect.value } })));
    const routerSelect = createSelect(this.context.routers.map((router) => ({ value: router.id, label: router.label })), rule.action.nodeId);
    routerSelect.addEventListener('change', () => this.updateRule(rule.id, (editable) => ({ ...editable, action: { ...editable.action, nodeId: routerSelect.value } })));
    action.append(createSentencePart(tr('ENTONCES', 'THEN')), actionSelect, imageSelect, createSentencePart(tr('en', 'on')), routerSelect);
    if (RULE_ACTIONS[rule.action.type].needsReplicas) {
      const replicasInput = createNumberInput(rule.action.replicas, { minimum: 1, maximum: MAXIMUM_RULE_REPLICAS, step: 1 });
      replicasInput.addEventListener('change', () =>
        this.updateRule(rule.id, (editable) => ({ ...editable, action: { ...editable.action, replicas: clampNumber(Math.round(Number(replicasInput.value)) || 1, 1, MAXIMUM_RULE_REPLICAS) } }))
      );
      action.append(createSentencePart(tr('con', 'with')), replicasInput, createSentencePart(tr('réplica(s)', 'replica(s)')));
    }
    const cooldownInput = createNumberInput(rule.cooldownSeconds, COOLDOWN_LIMITS);
    cooldownInput.addEventListener('change', () =>
      this.updateRule(rule.id, (editable) => ({ ...editable, cooldownSeconds: clampNumber(Number(cooldownInput.value) || 0, COOLDOWN_LIMITS.minimum, COOLDOWN_LIMITS.maximum) }))
    );
    action.append(createSentencePart(tr('· espera', '· wait')), cooldownInput, createSentencePart(tr('s antes de repetir', 's before repeating')));

    const state = createElement('p', 'rule-state', tr('Sin datos: inicia la simulación.', 'No data: start the simulation.'));
    this.stateElementsByRuleId.set(rule.id, state);
    card.append(header, condition, action, state);
    return card;
  }

  render() {
    this.stateElementsByRuleId.clear();
    this.addButton.disabled = this.rules.length >= MAXIMUM_RULES || this.context.routers.length === 0;
    if (this.rules.length === 0) {
      this.listContainer.replaceChildren(createElement('p', 'panel-hint', tr('No hay reglas. Pulsa «Añadir regla».', 'There are no rules. Press “Add rule”.')));
      return;
    }
    this.listContainer.replaceChildren(...this.rules.map((rule) => this.renderRule(rule)));
    if (this.lastRulesSnapshot) {
      this.updateLiveState(this.lastRulesSnapshot);
    }
  }

  updateLiveState(rulesSnapshot) {
    this.lastRulesSnapshot = rulesSnapshot;
    if (!rulesSnapshot) {
      return;
    }
    for (const rule of this.rules) {
      const element = this.stateElementsByRuleId.get(rule.id);
      const state = rulesSnapshot.stateByRuleId[rule.id];
      if (!element || !state) {
        continue;
      }
      const unit = RULE_METRICS[rule.condition.metric].unit;
      const valueText = state.currentValue === null ? tr('sin medida', 'not measured') : `${state.currentValue.toFixed(1)} ${unit}`;
      const conditionText = state.isConditionTrue ? tr(`se cumple desde hace ${state.trueForSeconds.toFixed(1)} s`, `true for ${state.trueForSeconds.toFixed(1)} s`) : tr('no se cumple', 'not true');
      element.textContent = tr(`Ahora: ${valueText} · ${conditionText} · veces que se ha disparado: ${state.firedCount}`, `Now: ${valueText} · ${conditionText} · times fired: ${state.firedCount}`);
      element.classList.toggle('is-true', state.isConditionTrue);
    }
    this.eventsList.replaceChildren(
      ...[...rulesSnapshot.recentEvents].reverse().map((event) => createElement('li', `event-${event.kind}`, `${event.time.toFixed(1)} s · ${event.text}`))
    );
  }
}
