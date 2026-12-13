import { tr } from '../../i18n/language.js';

const TOOLTIP_OFFSET_PX = 14;
const TOOLTIP_ROWS = 4;

function buildRows(rows) {
  const list = document.createElement('dl');
  list.className = 'packet-card-rows';
  for (const [label, value] of rows) {
    const term = document.createElement('dt');
    term.textContent = label;
    const definition = document.createElement('dd');
    definition.textContent = value;
    list.append(term, definition);
  }
  return list;
}

function buildHeading(description) {
  const heading = document.createElement('p');
  heading.className = 'packet-card-title';
  const marker = document.createElement('span');
  marker.className = description.plane === 'control' ? 'legend-diamond' : 'legend-swatch';
  marker.style.backgroundColor = description.color;
  heading.append(marker, ` ${description.title}`);
  return heading;
}

// Hover tooltip and pinned card for packets on the frozen view
export class PacketInspector {
  constructor({ tooltipElement, cardElement, onShowHeaders, onClose }) {
    this.tooltip = tooltipElement;
    this.card = cardElement;
    this.onShowHeaders = onShowHeaders;
    this.onClose = onClose;
  }

  showTooltip(description, position) {
    this.tooltip.replaceChildren(buildHeading(description), buildRows(description.rows.slice(0, TOOLTIP_ROWS)));
    const hint = document.createElement('p');
    hint.className = 'packet-card-hint';
    hint.textContent = tr('Pulsa para ver todos los detalles', 'Tap to see all the details');
    this.tooltip.appendChild(hint);
    this.tooltip.hidden = false;
    const stage = this.tooltip.parentElement;
    const maximumLeft = stage.clientWidth - this.tooltip.offsetWidth - 4;
    const maximumTop = stage.clientHeight - this.tooltip.offsetHeight - 4;
    this.tooltip.style.left = `${Math.max(4, Math.min(maximumLeft, position.x + TOOLTIP_OFFSET_PX))}px`;
    this.tooltip.style.top = `${Math.max(4, Math.min(maximumTop, position.y + TOOLTIP_OFFSET_PX))}px`;
  }

  hideTooltip() {
    this.tooltip.hidden = true;
  }

  showCard(description) {
    const closeButton = document.createElement('button');
    closeButton.type = 'button';
    closeButton.className = 'packet-card-close';
    closeButton.setAttribute('aria-label', tr('Cerrar', 'Close'));
    closeButton.textContent = '×';
    closeButton.addEventListener('click', () => {
      this.hideCard();
      this.onClose();
    });
    const content = [closeButton, buildHeading(description), buildRows(description.rows)];
    if (description.flowId || description.sctpPacketId || description.detailsLabel) {
      const headersButton = document.createElement('button');
      headersButton.type = 'button';
      headersButton.className = 'tool-button';
      headersButton.textContent = description.detailsLabel
        || (description.sctpPacketId ? tr('Ver sus chunks campo a campo', 'See its chunks field by field') : tr('Ver sus cabeceras IPv6 en este tramo', 'See its IPv6 headers on this segment'));
      headersButton.addEventListener('click', () => this.onShowHeaders(description));
      content.push(headersButton);
    }
    this.card.replaceChildren(...content);
    this.card.hidden = false;
  }

  hideCard() {
    this.card.hidden = true;
  }
}
