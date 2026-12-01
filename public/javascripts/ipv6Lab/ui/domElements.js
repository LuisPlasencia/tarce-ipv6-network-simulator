export function createElement(tagName, className, text) {
  const element = document.createElement(tagName);
  if (className) {
    element.className = className;
  }
  if (text !== undefined) {
    element.textContent = text;
  }
  return element;
}

export function createSelect(options, selectedValue) {
  const select = document.createElement('select');
  select.replaceChildren(
    ...options.map(({ value, label }) => {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = label;
      return option;
    })
  );
  select.value = selectedValue ?? (options[0] ? options[0].value : '');
  return select;
}

export function createNumberInput(value, { minimum, maximum, step }) {
  const input = document.createElement('input');
  input.type = 'number';
  input.min = String(minimum);
  input.max = String(maximum);
  input.step = String(step);
  input.value = String(value);
  return input;
}

export function createLabeledField(labelText, control, hint) {
  const label = createElement('label', 'plan-field');
  label.append(createElement('span', 'plan-field-label', labelText), control);
  if (hint) {
    label.appendChild(createElement('small', 'plan-field-hint', hint));
  }
  return label;
}

export function clampNumber(value, minimum, maximum) {
  return Math.min(maximum, Math.max(minimum, value));
}
