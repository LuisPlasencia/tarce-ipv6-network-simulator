import { SLICES } from '../catalog/sliceCatalog.js';
import { DISCIPLINE_DESCRIPTIONS } from '../inspection/resourceOccupancyView.js';
import { formatMbps, formatMs, formatPercent } from './labFormat.js';

const MINIMUM_LABELLED_SEGMENT_PERCENT = 9;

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

function createSegment(widthPercent, color, label, className) {
  const segment = createElement('span', `occupancy-segment ${className}`);
  segment.style.width = `${Math.max(0, widthPercent)}%`;
  segment.style.setProperty('--slice-color', color);
  segment.title = label;
  if (widthPercent >= MINIMUM_LABELLED_SEGMENT_PERCENT) {
    segment.textContent = label;
  }
  return segment;
}

function createBar(caption, segments) {
  const wrapper = createElement('div', 'occupancy-bar-block');
  const bar = createElement('div', 'occupancy-bar');
  bar.setAttribute('role', 'img');
  bar.setAttribute('aria-label', `${caption}: ${segments.map((segment) => segment.title).join(', ')}`);
  bar.append(...segments);
  wrapper.append(createElement('span', 'occupancy-bar-caption', caption), bar);
  return wrapper;
}

function describeLending(occupancy) {
  if (occupancy.guaranteedMbps === null) {
    return '—';
  }
  if (occupancy.borrowedMbps > 0.5) {
    return `recibe ${formatMbps(occupancy.borrowedMbps)}`;
  }
  return occupancy.unusedReservedMbps > 0.5 ? `presta hasta ${formatMbps(occupancy.unusedReservedMbps)}` : '—';
}

// Two bars over the same capacity: what the configuration reserves for each slice and what each one uses now
export class ResourceOccupancyPanel {
  constructor(containerElement) {
    this.container = containerElement;
  }

  render(view) {
    if (!view) {
      this.container.replaceChildren(createElement('p', 'panel-hint', 'Pulsa un enlace o una red de acceso del grafo para ver cómo se reparte entre las slices.'));
      return;
    }
    const discipline = DISCIPLINE_DESCRIPTIONS[view.discipline];
    const header = createElement('div', 'occupancy-header');
    header.append(
      createElement('h3', 'occupancy-title', view.title),
      createElement('span', 'occupancy-capacity', view.isUp ? `${formatMbps(view.capacityMbps)} · demanda ${formatPercent(view.utilization)} de la capacidad` : 'Enlace caído')
    );
    const mode = createElement('p', 'occupancy-mode');
    mode.append(createElement('strong', '', `${discipline.label}. `), discipline.explanation);

    const capacity = view.capacityMbps || 1;
    const hasReservation = SLICES.some((slice) => view.occupancyBySlice[slice.id].guaranteedMbps !== null);
    const reservedSegments = hasReservation
      ? SLICES.map((slice) => {
          const occupancy = view.occupancyBySlice[slice.id];
          return createSegment((occupancy.guaranteedMbps / capacity) * 100, slice.color, `${slice.label} ${formatMbps(occupancy.guaranteedMbps)}`, 'is-reserved');
        })
      : [createSegment(100, '#9AA9BA', 'Sin reserva: toda la capacidad es común', 'is-shared')];
    const carriedTotal = SLICES.reduce((total, slice) => total + view.occupancyBySlice[slice.id].carriedMbps, 0);
    const usedSegments = SLICES.map((slice) => {
      const occupancy = view.occupancyBySlice[slice.id];
      return createSegment((occupancy.carriedMbps / capacity) * 100, slice.color, `${slice.label} ${formatMbps(occupancy.carriedMbps)}`, 'is-used');
    });
    usedSegments.push(createSegment(Math.max(0, 100 - (carriedTotal / capacity) * 100), '#FFFFFF', `libre ${formatMbps(Math.max(0, capacity - carriedTotal))}`, 'is-free'));

    const lostSlices = SLICES.filter((slice) => view.occupancyBySlice[slice.id].lostMbps > 0.5);
    const overflow = createElement(
      'p',
      lostSlices.length ? 'occupancy-overflow' : 'occupancy-ok',
      lostSlices.length
        ? `No cabe todo: se pierden ${lostSlices.map((slice) => `${formatMbps(view.occupancyBySlice[slice.id].lostMbps)} de ${slice.label}`).join(', ')}.`
        : 'Todo el tráfico cabe en este recurso.'
    );

    const table = createElement('table', 'data-table compact-table occupancy-table');
    const headRow = createElement('tr');
    for (const heading of ['Slice', 'Reservado', 'Demanda', 'Cursado', 'Préstamo', 'Pérdida', 'Cola']) {
      const cell = createElement('th', '', heading);
      cell.scope = 'col';
      headRow.appendChild(cell);
    }
    const head = createElement('thead');
    head.appendChild(headRow);
    const body = createElement('tbody');
    for (const slice of SLICES) {
      const occupancy = view.occupancyBySlice[slice.id];
      const row = createElement('tr');
      const nameCell = createElement('td');
      const swatch = createElement('span', 'legend-swatch');
      swatch.style.backgroundColor = slice.color;
      nameCell.append(swatch, ` ${slice.label}`);
      row.appendChild(nameCell);
      for (const text of [
        occupancy.guaranteedMbps === null ? 'sin reserva' : formatMbps(occupancy.guaranteedMbps),
        formatMbps(occupancy.demandMbps),
        formatMbps(occupancy.carriedMbps),
        describeLending(occupancy),
        occupancy.demandMbps > 0 ? formatPercent(occupancy.lostMbps / occupancy.demandMbps, 1) : '—',
        occupancy.demandMbps > 0 ? formatMs(occupancy.queueDelayMs) : '—'
      ]) {
        row.appendChild(createElement('td', 'numeric-cell', text));
      }
      body.appendChild(row);
    }
    table.append(head, body);

    const notes = createElement('p', 'panel-hint', [view.technologyNote, view.shareSource].filter(Boolean).join(' '));
    const summaryColumn = createElement('div', 'occupancy-column');
    summaryColumn.append(header, mode, createBar('Reservado por configuración', reservedSegments), createBar('Ocupado ahora', usedSegments), overflow);
    const detailColumn = createElement('div', 'occupancy-column');
    const tableScroll = createElement('div', 'table-scroll');
    tableScroll.appendChild(table);
    detailColumn.append(tableScroll, notes);
    this.container.replaceChildren(summaryColumn, detailColumn);
  }
}
