export function createElement(tagName, className, text) {
  const element = document.createElement(tagName);
  if (className) {
    element.className = className;
  }
  if (text !== undefined && text !== null) {
    element.textContent = text;
  }
  return element;
}

export function createTable(headers, rows, className = 'data-table compact-table') {
  const table = createElement('table', className);
  const headerRow = table.createTHead().insertRow();
  for (const header of headers) {
    headerRow.appendChild(createElement('th', '', header));
  }
  const body = table.createTBody();
  for (const cells of rows) {
    const row = body.insertRow();
    for (const cell of cells) {
      const tableCell = row.insertCell();
      if (cell instanceof Node) {
        tableCell.appendChild(cell);
      } else {
        tableCell.textContent = cell;
      }
    }
  }
  return table;
}

export function createButton(text, className, onClick) {
  const button = createElement('button', className, text);
  button.type = 'button';
  button.addEventListener('click', onClick);
  return button;
}

export function createStatTile(label, value, detail) {
  const tile = createElement('div', 'stat-tile');
  tile.append(createElement('span', 'stat-value', value), createElement('span', 'stat-label', label));
  if (detail) {
    tile.appendChild(createElement('span', 'stat-detail', detail));
  }
  return tile;
}

export function createSelectOption(value, label) {
  const option = document.createElement('option');
  option.value = value;
  option.textContent = label;
  return option;
}
