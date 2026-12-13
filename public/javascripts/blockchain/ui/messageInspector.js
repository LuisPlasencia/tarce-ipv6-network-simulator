import { tr } from '../../i18n/language.js';
import { CATEGORY_LABELS, CATEGORY_COLORS } from '../network/messageCatalog.js';
import { buildMessageHeaderStack } from '../network/headerStack.js';
import { createElement, createTable } from './domHelpers.js';
import { formatBytes, formatSimulatedTime } from './blockchainFormat.js';

const VISIBLE_ROWS = 40;

// Chronological list of messages with category filters; a row opens the full stack of headers of that message
export class MessageInspector {
  constructor({ filtersElement, listElement, detailElement, onInspect }) {
    this.listElement = listElement;
    this.detailElement = detailElement;
    this.onInspect = onInspect;
    this.hiddenCategories = new Set(['maintenance']);
    this.isPaused = false;
    for (const [category, label] of Object.entries(CATEGORY_LABELS)) {
      const option = createElement('label', 'category-filter');
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = !this.hiddenCategories.has(category);
      checkbox.addEventListener('change', () => {
        if (checkbox.checked) this.hiddenCategories.delete(category); else this.hiddenCategories.add(category);
        if (this.lastSnapshot) this.render(this.lastSnapshot);
      });
      const swatch = createElement('span', 'category-swatch');
      swatch.style.background = CATEGORY_COLORS[category];
      option.append(checkbox, swatch, ` ${label}`);
      filtersElement.appendChild(option);
    }
  }

  render(snapshot) {
    this.lastSnapshot = snapshot;
    const messages = snapshot.messages.filter((entry) => !this.hiddenCategories.has(entry.category)).slice(-VISIBLE_ROWS).reverse();
    if (messages.length === 0) {
      this.listElement.replaceChildren(createElement('p', 'panel-hint', tr('No hay mensajes de las categorías elegidas.', 'There are no messages of the chosen categories.')));
      return;
    }
    const rows = messages.map((entry) => {
      const typeCell = createElement('button', 'message-type-button', entry.type);
      typeCell.type = 'button';
      typeCell.style.borderLeftColor = CATEGORY_COLORS[entry.category];
      typeCell.addEventListener('click', () => this.onInspect(entry.messageId));
      return [formatSimulatedTime(entry.time), typeCell, `${entry.fromPeerId} → ${entry.toPeerId}${entry.lost ? ` ✗ ${tr('perdido', 'lost')}` : ''}`, formatBytes(entry.bytes), String(entry.routerHops)];
    });
    const wrapper = createElement('div', 'table-scroll message-list-scroll');
    wrapper.appendChild(createTable([tr('Tiempo', 'Time'), tr('Mensaje', 'Message'), tr('De → a', 'From → to'), tr('Tamaño', 'Size'), tr('Routers', 'Routers')], rows));
    this.listElement.replaceChildren(wrapper);
  }

  showDetail(entry, addressOf) {
    if (!entry) {
      this.detailElement.replaceChildren(createElement('p', 'panel-hint', tr('Ese mensaje ya no está en el registro.', 'That message is no longer in the log.')));
      return;
    }
    const heading = createElement('h3', 'panel-heading', `${entry.type} · ${entry.fromPeerId} → ${entry.toPeerId} · ${formatBytes(entry.bytes)}`);
    const route = createElement('p', 'panel-hint', `${tr('Ruta IPv6', 'IPv6 route')}: ${entry.nodePath.join(' → ')}`);
    const layers = buildMessageHeaderStack(entry, addressOf).map((layer) => {
      const block = createElement('details', 'header-layer');
      block.open = true;
      block.appendChild(createElement('summary', '', `${layer.title} · ${layer.bytes} B`));
      if (layer.purpose) {
        block.appendChild(createElement('p', 'header-layer-purpose', layer.purpose));
      }
      block.appendChild(createTable([tr('Campo', 'Field'), tr('Valor', 'Value'), tr('Nota', 'Note')], layer.fields.map((item) => [item.name, item.value, item.note])));
      return block;
    });
    this.detailElement.replaceChildren(heading, route, ...layers);
  }
}
