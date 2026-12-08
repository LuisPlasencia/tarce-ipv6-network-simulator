import { DISCIPLINE_DESCRIPTIONS } from '../inspection/resourceOccupancyView.js';
import { formatMbps, formatMs, formatPercent } from './labFormat.js';
import { tr } from '../../i18n/language.js';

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
    return tr(`recibe ${formatMbps(occupancy.borrowedMbps)}`, `receives ${formatMbps(occupancy.borrowedMbps)}`);
  }
  return occupancy.unusedReservedMbps > 0.5 ? tr(`presta hasta ${formatMbps(occupancy.unusedReservedMbps)}`, `lends up to ${formatMbps(occupancy.unusedReservedMbps)}`) : '—';
}

// Two bars over the same capacity: what the configuration reserves for each slice and what each one uses now
export class ResourceOccupancyPanel {
  constructor(containerElement) {
    this.container = containerElement;
  }

  render(view) {
    if (!view) {
      this.container.replaceChildren(createElement('p', 'panel-hint', tr('Pulsa un enlace o una red de acceso del grafo para ver cómo se reparte entre las slices.', 'Tap a link or an access network in the graph to see how it is shared among the slices.')));
      return;
    }
    const discipline = DISCIPLINE_DESCRIPTIONS[view.discipline];
    const header = createElement('div', 'occupancy-header');
    header.append(
      createElement('h3', 'occupancy-title', view.title),
      createElement('span', 'occupancy-capacity', view.isUp ? tr(`${formatMbps(view.capacityMbps)} · demanda ${formatPercent(view.utilization)} de la capacidad`, `${formatMbps(view.capacityMbps)} · demand ${formatPercent(view.utilization)} of capacity`) : tr('Enlace caído', 'Link down'))
    );
    const mode = createElement('p', 'occupancy-mode');
    mode.append(createElement('strong', '', `${discipline.label}. `), discipline.explanation);

    const capacity = view.capacityMbps || 1;
    const hasReservation = view.slices.some((slice) => view.occupancyBySlice[slice.id].guaranteedMbps !== null);
    const reservedSegments = hasReservation
      ? view.slices.map((slice) => {
          const occupancy = view.occupancyBySlice[slice.id];
          return createSegment((occupancy.guaranteedMbps / capacity) * 100, slice.color, `${slice.label} ${formatMbps(occupancy.guaranteedMbps)}`, 'is-reserved');
        })
      : [createSegment(100, '#9AA9BA', tr('Sin reserva: toda la capacidad es común', 'No reservation: all the capacity is shared'), 'is-shared')];
    const carriedTotal = view.slices.reduce((total, slice) => total + view.occupancyBySlice[slice.id].carriedMbps, 0);
    const usedSegments = view.slices.map((slice) => {
      const occupancy = view.occupancyBySlice[slice.id];
      return createSegment((occupancy.carriedMbps / capacity) * 100, slice.color, `${slice.label} ${formatMbps(occupancy.carriedMbps)}`, 'is-used');
    });
    usedSegments.push(createSegment(Math.max(0, 100 - (carriedTotal / capacity) * 100), '#FFFFFF', tr(`libre ${formatMbps(Math.max(0, capacity - carriedTotal))}`, `free ${formatMbps(Math.max(0, capacity - carriedTotal))}`), 'is-free'));

    const lostSlices = view.slices.filter((slice) => view.occupancyBySlice[slice.id].lostMbps > 0.5);
    const overflow = createElement(
      'p',
      lostSlices.length ? 'occupancy-overflow' : 'occupancy-ok',
      lostSlices.length
        ? tr(`No cabe todo: se pierden ${lostSlices.map((slice) => `${formatMbps(view.occupancyBySlice[slice.id].lostMbps)} de ${slice.label}`).join(', ')}.`, `Not everything fits: lost ${lostSlices.map((slice) => `${formatMbps(view.occupancyBySlice[slice.id].lostMbps)} of ${slice.label}`).join(', ')}.`)
        : tr('Todo el tráfico cabe en este recurso.', 'All the traffic fits in this resource.')
    );

    const table = createElement('table', 'data-table compact-table occupancy-table');
    const headRow = createElement('tr');
    for (const heading of ['Slice', tr('Reservado', 'Reserved'), tr('Demanda', 'Demand'), tr('Cursado', 'Carried'), tr('Préstamo', 'Borrowed'), tr('Pérdida', 'Loss'), tr('Cola', 'Queue')]) {
      const cell = createElement('th', '', heading);
      cell.scope = 'col';
      headRow.appendChild(cell);
    }
    const head = createElement('thead');
    head.appendChild(headRow);
    const body = createElement('tbody');
    for (const slice of view.slices) {
      const occupancy = view.occupancyBySlice[slice.id];
      const row = createElement('tr');
      const nameCell = createElement('td');
      const swatch = createElement('span', 'legend-swatch');
      swatch.style.backgroundColor = slice.color;
      nameCell.append(swatch, ` ${slice.label}`);
      row.appendChild(nameCell);
      for (const text of [
        occupancy.guaranteedMbps === null ? tr('sin reserva', 'no reservation') : formatMbps(occupancy.guaranteedMbps),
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
    summaryColumn.append(header, mode, createBar(tr('Reservado por configuración', 'Reserved by configuration'), reservedSegments), createBar(tr('Ocupado ahora', 'In use now'), usedSegments), overflow);
    const detailColumn = createElement('div', 'occupancy-column');
    const tableScroll = createElement('div', 'table-scroll');
    tableScroll.appendChild(table);
    detailColumn.append(tableScroll, notes);
    this.container.replaceChildren(summaryColumn, detailColumn);
  }
}
