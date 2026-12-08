import { TRAFFIC_TYPES } from '../catalog/trafficTypes.js';
import { describeDscp, MAXIMUM_DSCP } from '../catalog/dscpCodepoints.js';
import {
  createDefaultSlicePlan,
  createSliceIdentifier,
  CUSTOM_SLICE_COLORS,
  MAXIMUM_SLICES,
  STANDARD_SLICE_SERVICE_TYPES,
  OPERATOR_SPECIFIC_SST_MINIMUM
} from '../catalog/slicePlan.js';
import { createDefaultSliceShares } from '../catalog/sliceCatalog.js';
import { validateSlicePlan } from '../catalog/slicePlanValidator.js';
import { tr } from '../../i18n/language.js';

const NEW_SLICE_SHARE_PERCENT = 10;

function createElement(tagName, className, text) {
  const element = document.createElement(tagName);
  if (className) {
    element.className = className;
  }
  if (text !== undefined) {
    element.textContent = text;
  }
  return element;
}

function createField(labelText, input, hint) {
  const label = createElement('label', 'plan-field');
  label.append(createElement('span', 'plan-field-label', labelText), input);
  if (hint) {
    label.appendChild(createElement('small', 'plan-field-hint', hint));
  }
  return label;
}

function createInput(type, value, attributes = {}) {
  const input = document.createElement('input');
  input.type = type;
  input.value = value ?? '';
  for (const [name, attributeValue] of Object.entries(attributes)) {
    input.setAttribute(name, attributeValue);
  }
  return input;
}

function describeSst(sst) {
  if (STANDARD_SLICE_SERVICE_TYPES[sst]) {
    return tr(`estándar: ${STANDARD_SLICE_SERVICE_TYPES[sst]}`, `standard: ${STANDARD_SLICE_SERVICE_TYPES[sst]}`);
  }
  return sst >= OPERATOR_SPECIFIC_SST_MINIMUM ? tr('propio del operador', 'operator-specific') : tr('reservado', 'reserved');
}

// Draft editor of the slice plan: slices (order = priority), identifiers, marking, share, SLA and which slice
// carries each traffic type. Nothing reaches the network until the plan is valid and applied
export class SlicePlanEditor {
  constructor({ container, validationList, applyButton, discardButton, resetButton, statusElement, onApply }) {
    this.container = container;
    this.validationList = validationList;
    this.applyButton = applyButton;
    this.statusElement = statusElement;
    this.onApply = onApply;
    this.draft = null;
    this.isDirty = false;
    this.isHopByHopEnabled = false;
    applyButton.addEventListener('click', () => this.apply());
    discardButton.addEventListener('click', () => {
      this.isDirty = false;
      this.loadFromSettings(this.lastSettings);
    });
    resetButton.addEventListener('click', () => {
      const plan = createDefaultSlicePlan();
      this.draft = { plan, shares: createDefaultSliceShares(plan.slices) };
      this.markDirty();
    });
  }

  // Follows the applied settings unless the user is in the middle of an edit
  showSettings(settings) {
    this.lastSettings = settings;
    this.isHopByHopEnabled = settings.hopByHopSliceOption;
    if (!this.isDirty) {
      this.loadFromSettings(settings);
    } else {
      this.renderValidation();
    }
  }

  loadFromSettings(settings) {
    if (!settings) {
      return;
    }
    this.draft = { plan: structuredClone(settings.slicePlan), shares: { ...settings.sliceSharePercent } };
    for (const slice of this.draft.plan.slices) {
      this.draft.shares[slice.id] = this.draft.shares[slice.id] ?? slice.defaultSharePercent;
    }
    this.render();
  }

  markDirty() {
    this.isDirty = true;
    this.render();
  }

  buildPlanToApply() {
    const plan = structuredClone(this.draft.plan);
    for (const slice of plan.slices) {
      slice.defaultSharePercent = this.draft.shares[slice.id];
    }
    return plan;
  }

  apply() {
    const plan = this.buildPlanToApply();
    if (!validateSlicePlan(plan, { isHopByHopEnabled: this.isHopByHopEnabled }).isValid()) {
      return;
    }
    this.isDirty = false;
    this.onApply(plan, { ...this.draft.shares });
    this.render();
  }

  updateSlice(sliceIndex, changes) {
    Object.assign(this.draft.plan.slices[sliceIndex], changes);
    this.isDirty = true;
    this.renderValidation();
  }

  moveSlice(sliceIndex, offset) {
    const slices = this.draft.plan.slices;
    const targetIndex = sliceIndex + offset;
    if (targetIndex < 0 || targetIndex >= slices.length) {
      return;
    }
    [slices[sliceIndex], slices[targetIndex]] = [slices[targetIndex], slices[sliceIndex]];
    this.markDirty();
  }

  removeSlice(sliceIndex) {
    const [removed] = this.draft.plan.slices.splice(sliceIndex, 1);
    delete this.draft.shares[removed.id];
    const fallbackSlice = this.draft.plan.slices[this.draft.plan.slices.length - 1];
    for (const [trafficTypeId, sliceId] of Object.entries(this.draft.plan.sliceIdByTrafficType)) {
      if (sliceId === removed.id && fallbackSlice) {
        this.draft.plan.sliceIdByTrafficType[trafficTypeId] = fallbackSlice.id;
      }
    }
    this.markDirty();
  }

  addSlice() {
    const slices = this.draft.plan.slices;
    if (slices.length >= MAXIMUM_SLICES) {
      return;
    }
    const usedSst = new Set(slices.map((slice) => slice.sst));
    let sst = OPERATOR_SPECIFIC_SST_MINIMUM;
    while (usedSst.has(sst)) {
      sst += 1;
    }
    const label = `Slice ${slices.length + 1}`;
    const id = createSliceIdentifier(label, new Set(slices.map((slice) => slice.id)));
    slices.push({
      id,
      label,
      name: tr('Nueva slice', 'New slice'),
      sst,
      sliceDifferentiator: '000001',
      fiveQi: 9,
      dscpName: describeDscp(26),
      dscp: 26,
      color: CUSTOM_SLICE_COLORS[slices.length % CUSTOM_SLICE_COLORS.length],
      latencyTargetMs: 30,
      lossTargetPercent: 1,
      defaultSharePercent: NEW_SLICE_SHARE_PERCENT,
      isLowLatency: false
    });
    this.draft.shares[id] = NEW_SLICE_SHARE_PERCENT;
    this.markDirty();
  }

  render() {
    if (!this.draft) {
      return;
    }
    const cards = this.draft.plan.slices.map((slice, sliceIndex) => this.renderSliceCard(slice, sliceIndex));
    const addButton = createElement('button', 'tool-button', tr('Añadir slice', 'Add slice'));
    addButton.type = 'button';
    addButton.disabled = this.draft.plan.slices.length >= MAXIMUM_SLICES;
    addButton.addEventListener('click', () => this.addSlice());
    this.container.replaceChildren(...cards, addButton, this.renderTrafficAssignment());
    this.renderValidation();
  }

  renderSliceCard(slice, sliceIndex) {
    const card = createElement('details', 'plan-slice');
    card.open = sliceIndex === 0 || slice.id.startsWith('slice');
    card.style.setProperty('--slice-color', slice.color);
    const summary = createElement('summary', 'plan-slice-summary');
    const swatch = createElement('span', 'legend-swatch');
    swatch.style.backgroundColor = slice.color;
    summary.append(swatch, ` ${sliceIndex + 1}. ${slice.label}`, createElement('small', '', ` · SST ${slice.sst} · DSCP ${describeDscp(slice.dscp)} · ${this.draft.shares[slice.id]} %`));
    card.appendChild(summary);

    const labelInput = createInput('text', slice.label, { maxlength: '24' });
    labelInput.addEventListener('change', () => this.updateSlice(sliceIndex, { label: labelInput.value.trim() }));
    const nameInput = createInput('text', slice.name, { maxlength: '40' });
    nameInput.addEventListener('change', () => this.updateSlice(sliceIndex, { name: nameInput.value.trim() }));
    const colorInput = createInput('color', slice.color);
    colorInput.addEventListener('change', () => {
      this.updateSlice(sliceIndex, { color: colorInput.value.toUpperCase() });
      swatch.style.backgroundColor = colorInput.value;
    });
    const sstInput = createInput('number', slice.sst, { min: '1', max: '255', step: '1' });
    const sstHint = createElement('small', 'plan-field-hint', describeSst(slice.sst));
    sstInput.addEventListener('change', () => {
      this.updateSlice(sliceIndex, { sst: Number(sstInput.value) });
      sstHint.textContent = describeSst(Number(sstInput.value));
    });
    const sdInput = createInput('text', slice.sliceDifferentiator, { maxlength: '6', pattern: '[0-9A-Fa-f]{6}' });
    sdInput.addEventListener('change', () => this.updateSlice(sliceIndex, { sliceDifferentiator: sdInput.value.toUpperCase() }));
    const fiveQiInput = createInput('number', slice.fiveQi, { min: '1', max: '255', step: '1' });
    fiveQiInput.addEventListener('change', () => this.updateSlice(sliceIndex, { fiveQi: Number(fiveQiInput.value) }));
    const dscpInput = createInput('number', slice.dscp, { min: '0', max: String(MAXIMUM_DSCP), step: '1' });
    const dscpHint = createElement('small', 'plan-field-hint', `= ${describeDscp(slice.dscp)}`);
    dscpInput.addEventListener('change', () => {
      const dscp = Number(dscpInput.value);
      this.updateSlice(sliceIndex, { dscp, dscpName: describeDscp(dscp) });
      dscpHint.textContent = `= ${describeDscp(dscp)}`;
    });
    const shareInput = createInput('number', this.draft.shares[slice.id], { min: '0', max: '100', step: '1' });
    shareInput.addEventListener('change', () => {
      this.draft.shares[slice.id] = Number(shareInput.value);
      this.updateSlice(sliceIndex, { defaultSharePercent: Number(shareInput.value) });
    });

    const hasAgreement = slice.latencyTargetMs !== null;
    const agreementInput = createInput('checkbox', '');
    agreementInput.checked = hasAgreement;
    const latencyInput = createInput('number', slice.latencyTargetMs ?? 50, { min: '1', step: '1' });
    const lossInput = createInput('number', slice.lossTargetPercent ?? 1, { min: '0', max: '100', step: '0.1' });
    latencyInput.disabled = !hasAgreement;
    lossInput.disabled = !hasAgreement;
    agreementInput.addEventListener('change', () => {
      latencyInput.disabled = !agreementInput.checked;
      lossInput.disabled = !agreementInput.checked;
      this.updateSlice(sliceIndex, {
        latencyTargetMs: agreementInput.checked ? Number(latencyInput.value) : null,
        lossTargetPercent: agreementInput.checked ? Number(lossInput.value) : null
      });
    });
    latencyInput.addEventListener('change', () => this.updateSlice(sliceIndex, { latencyTargetMs: Number(latencyInput.value) }));
    lossInput.addEventListener('change', () => this.updateSlice(sliceIndex, { lossTargetPercent: Number(lossInput.value) }));
    const lowLatencyInput = createInput('checkbox', '');
    lowLatencyInput.checked = Boolean(slice.isLowLatency);
    lowLatencyInput.addEventListener('change', () => this.updateSlice(sliceIndex, { isLowLatency: lowLatencyInput.checked }));

    const sstField = createField('SST', sstInput);
    sstField.appendChild(sstHint);
    const dscpField = createField('DSCP', dscpInput);
    dscpField.appendChild(dscpHint);
    const agreementField = createElement('label', 'plan-checkbox');
    agreementField.append(agreementInput, tr(' Tiene SLA', ' Has an SLA'));
    const lowLatencyField = createElement('label', 'plan-checkbox');
    lowLatencyField.append(lowLatencyInput, tr(' Baja latencia (mini-slots 5G y Flex-Algo)', ' Low latency (5G mini-slots and Flex-Algo)'));

    const grid = createElement('div', 'plan-grid');
    grid.append(
      createField(tr('Nombre', 'Name'), labelInput),
      createField(tr('Descripción', 'Description'), nameInput),
      sstField,
      createField('SD (hex)', sdInput),
      createField('5QI', fiveQiInput),
      dscpField,
      createField(tr('Cuota (%)', 'Share (%)'), shareInput),
      createField(tr('Color', 'Colour'), colorInput),
      agreementField,
      lowLatencyField,
      createField(tr('Latencia máx. (ms)', 'Max. latency (ms)'), latencyInput),
      createField(tr('Pérdidas máx. (%)', 'Max. loss (%)'), lossInput)
    );

    const actions = createElement('div', 'plan-actions');
    const upButton = createElement('button', 'tool-button', tr('↑ Más prioridad', '↑ Higher priority'));
    upButton.type = 'button';
    upButton.disabled = sliceIndex === 0;
    upButton.addEventListener('click', () => this.moveSlice(sliceIndex, -1));
    const downButton = createElement('button', 'tool-button', tr('↓ Menos prioridad', '↓ Lower priority'));
    downButton.type = 'button';
    downButton.disabled = sliceIndex === this.draft.plan.slices.length - 1;
    downButton.addEventListener('click', () => this.moveSlice(sliceIndex, 1));
    const removeButton = createElement('button', 'tool-button tool-button-danger', tr('Eliminar', 'Delete'));
    removeButton.type = 'button';
    removeButton.disabled = this.draft.plan.slices.length <= 1;
    removeButton.addEventListener('click', () => this.removeSlice(sliceIndex));
    actions.append(upButton, downButton, removeButton);
    card.append(grid, actions);
    return card;
  }

  renderTrafficAssignment() {
    const section = createElement('div', 'plan-assignment');
    section.appendChild(createElement('p', 'plan-assignment-title', tr('Qué tráfico va a cada slice', 'Which traffic goes to each slice')));
    for (const trafficType of TRAFFIC_TYPES) {
      const select = document.createElement('select');
      for (const slice of this.draft.plan.slices) {
        const option = document.createElement('option');
        option.value = slice.id;
        option.textContent = slice.label;
        select.appendChild(option);
      }
      select.value = this.draft.plan.sliceIdByTrafficType[trafficType.id];
      select.addEventListener('change', () => {
        this.draft.plan.sliceIdByTrafficType[trafficType.id] = select.value;
        this.markDirty();
      });
      section.appendChild(createField(trafficType.label, select));
    }
    return section;
  }

  renderValidation() {
    const report = validateSlicePlan(this.buildPlanToApply(), { isHopByHopEnabled: this.isHopByHopEnabled });
    const items = [
      ...report.errors.map((entry) => createElement('li', 'validation-item validation-error', entry.message)),
      ...report.warnings.map((entry) => createElement('li', 'validation-item validation-warning', entry.message))
    ];
    if (items.length === 0) {
      items.push(createElement('li', 'validation-item validation-ok', tr('El plan es válido.', 'The plan is valid.')));
    }
    this.validationList.replaceChildren(...items);
    this.applyButton.disabled = !report.isValid() || !this.isDirty;
    this.statusElement.textContent = this.isDirty ? tr('Hay cambios sin aplicar.', 'There are changes not applied.') : tr('El plan aplicado es el que ves.', 'The applied plan is the one you see.');
  }
}
