// Collapsible tables of header fields (name, value, explanation), shared by the IPv6 and SCTP analysers
export function renderHeaderLayers(layers) {
  return layers.map((layer) => {
    const details = document.createElement('details');
    details.className = 'header-layer';
    details.open = true;
    const summary = document.createElement('summary');
    summary.textContent = layer.title;
    const table = document.createElement('table');
    table.className = 'data-table compact-table';
    for (const headerField of layer.fields) {
      const row = document.createElement('tr');
      const nameCell = document.createElement('th');
      nameCell.scope = 'row';
      nameCell.textContent = headerField.name;
      const valueCell = document.createElement('td');
      valueCell.className = 'header-value';
      valueCell.textContent = headerField.value;
      const noteCell = document.createElement('td');
      noteCell.className = 'header-note';
      noteCell.textContent = headerField.note;
      row.append(nameCell, valueCell, noteCell);
      table.appendChild(row);
    }
    details.append(summary, table);
    return details;
  });
}

// Boxes linked by their Next Header value: IPv6 → Hop-by-Hop → transport
export function renderHeaderChain(chain) {
  const list = document.createElement('ol');
  list.className = 'header-chain';
  chain.forEach((entry, entryIndex) => {
    const item = document.createElement('li');
    item.className = 'header-chain-item';
    item.textContent = entry.label;
    const next = chain[entryIndex + 1];
    if (next && next.nextHeader !== undefined) {
      const arrow = document.createElement('span');
      arrow.className = 'header-chain-link';
      arrow.textContent = `→ Next Header ${next.nextHeader}`;
      item.appendChild(arrow);
    }
    list.appendChild(item);
  });
  return list;
}
