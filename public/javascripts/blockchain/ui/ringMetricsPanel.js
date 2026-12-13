import { tr } from '../../i18n/language.js';
import { CATEGORY_LABELS } from '../network/messageCatalog.js';
import { createElement, createTable, createStatTile as statTile } from './domHelpers.js';
import { formatNumber, formatPercent, formatBytes, formatSimulatedTime } from './blockchainFormat.js';

const EVENT_LABELS = {
  join: tr('se une', 'joins'),
  leave: tr('sale', 'leaves'),
  fail: tr('falla', 'fails'),
  lookup: tr('busca', 'looks up'),
  block: tr('mina un bloque', 'mines a block'),
  reorg: tr('reorganiza su cadena', 'reorganizes its chain'),
  transaction: tr('envía una transacción', 'sends a transaction'),
  'double-spend': tr('intenta un doble gasto', 'attempts a double spend'),
  tampered: tr('envía una transacción alterada', 'sends a tampered transaction')
};

// Health of the overlay and its cost on the network
export class RingMetricsPanel {
  constructor({ tilesElement, trafficElement, eventsElement }) {
    this.tilesElement = tilesElement;
    this.trafficElement = trafficElement;
    this.eventsElement = eventsElement;
  }

  render(snapshot) {
    const health = snapshot.ringHealth;
    const userLookups = snapshot.lookups.filter((lookup) => lookup.completedAt !== null);
    const averageHops = userLookups.length > 0 ? userLookups.reduce((total, lookup) => total + lookup.hopCount, 0) / userLookups.length : null;
    const expectedHops = health.peerCount > 1 ? 0.5 * Math.log2(health.peerCount) : 0;
    const correctLookups = userLookups.filter((lookup) => lookup.ownerPeerId === lookup.idealOwnerPeerId).length;
    this.tilesElement.replaceChildren(
      statTile(tr('Peers en el anillo', 'Peers on the ring'), String(health.peerCount)),
      statTile(tr('Sucesores correctos', 'Correct successors'), `${health.correctSuccessors}/${health.peerCount}`, health.isConsistent ? tr('anillo consistente', 'consistent ring') : tr('reparándose…', 'repairing…')),
      statTile(tr('Predecesores correctos', 'Correct predecessors'), `${health.correctPredecessors}/${health.peerCount}`),
      statTile(tr('Fingers correctos', 'Correct fingers'), formatPercent(health.correctFingerShare)),
      statTile(tr('Saltos por búsqueda', 'Hops per lookup'), averageHops === null ? '—' : formatNumber(averageHops, 2), tr(`½·log₂N = ${formatNumber(expectedHops, 2)}`, `½·log₂N = ${formatNumber(expectedHops, 2)}`)),
      statTile(tr('Búsquedas correctas', 'Correct lookups'), userLookups.length === 0 ? '—' : `${correctLookups}/${userLookups.length}`),
      statTile(tr('Conexiones QUIC', 'QUIC connections'), String(snapshot.quicConnections))
    );
    const categories = Object.keys(snapshot.counters.messagesByCategory);
    this.trafficElement.replaceChildren(createTable(
      [tr('Tipo de mensaje', 'Message type'), tr('Mensajes', 'Messages'), tr('Bytes', 'Bytes'), tr('Por segundo', 'Per second')],
      categories.map((category) => [
        CATEGORY_LABELS[category] || category,
        String(snapshot.counters.messagesByCategory[category]),
        formatBytes(snapshot.counters.bytesByCategory[category]),
        snapshot.time > 0 ? formatNumber(snapshot.counters.messagesByCategory[category] / snapshot.time, 1) : '—'
      ])
    ));
    const events = snapshot.events.slice(-12).reverse();
    this.eventsElement.replaceChildren(events.length === 0
      ? createElement('p', 'panel-hint', tr('Todavía no ha pasado nada.', 'Nothing has happened yet.'))
      : createElement('ul', 'event-list'));
    for (const event of events) {
      this.eventsElement.firstChild.appendChild(createElement('li', '', `${formatSimulatedTime(event.time)} · ${event.peerId} ${EVENT_LABELS[event.kind] || event.kind}${event.keyLabel ? ` «${event.keyLabel}»` : ''}${event.height !== undefined ? ` #${event.height}` : ''}${event.depth ? ` (${event.depth})` : ''}`));
    }
  }
}
