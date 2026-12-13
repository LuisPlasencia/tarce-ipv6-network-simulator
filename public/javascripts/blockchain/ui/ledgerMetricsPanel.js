import { tr } from '../../i18n/language.js';
import { createStatTile } from './domHelpers.js';
import { formatNumber, formatPercent } from './blockchainFormat.js';

// Cost of spreading transactions and blocks over the overlay
export class LedgerMetricsPanel {
  constructor(tilesElement) {
    this.tilesElement = tilesElement;
  }

  render(snapshot) {
    const ledger = snapshot.ledger;
    if (!ledger) {
      this.tilesElement.replaceChildren();
      return;
    }
    const counters = ledger.counters;
    const traced = ledger.transactions.filter((trace) => trace.reachedPeerIds.length > 0);
    const messagesPerTransaction = traced.length > 0 ? traced.reduce((total, trace) => total + trace.messages, 0) / traced.length : null;
    const onlineCount = snapshot.peers.filter((peer) => peer.isOnline).length;
    this.tilesElement.replaceChildren(
      createStatTile(tr('Mensajes TX por transacción', 'TX messages per transaction'), messagesPerTransaction === null ? '—' : formatNumber(messagesPerTransaction, 1), tr(`mínimo N−1 = ${onlineCount - 1}`, `minimum N−1 = ${onlineCount - 1}`)),
      createStatTile(tr('TX duplicadas recibidas', 'Duplicate TX received'), String(counters.duplicateTransactions), ledger.broadcastMode === 'chord' ? 'El-Ansary' : 'gossip'),
      createStatTile(tr('Anuncios INV', 'INV announcements'), String(counters.inventoryMessages), counters.inventoryMessages > 0 ? tr(`${formatPercent(counters.redundantInventory / counters.inventoryMessages)} redundantes`, `${formatPercent(counters.redundantInventory / counters.inventoryMessages)} redundant`) : ''),
      createStatTile(tr('Mensajes BLOCK', 'BLOCK messages'), String(counters.blockMessages)),
      createStatTile(tr('Dobles gastos detectados', 'Double spends detected'), String(counters.conflicts)),
      createStatTile(tr('Firmas inválidas', 'Invalid signatures'), String(counters.invalidSignatures)),
      createStatTile(tr('Firmas ECDSA verificadas', 'ECDSA signatures verified'), String(counters.signatureVerifications), tr('una vez por transacción', 'once per transaction'))
    );
  }
}
