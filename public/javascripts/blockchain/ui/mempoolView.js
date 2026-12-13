import { tr } from '../../i18n/language.js';
import { createElement, createTable } from './domHelpers.js';
import { formatCoins, formatInteger, formatNumber, formatSimulatedTime, shortHash } from './blockchainFormat.js';

const REFUSAL_LABELS = {
  'invalid-signature': tr('firma inválida', 'invalid signature'),
  'double-spend-conflict': tr('doble gasto', 'double spend'),
  'nonce-already-used': tr('nonce ya usado', 'nonce already used'),
  'insufficient-funds': tr('saldo insuficiente', 'insufficient funds')
};

const KIND_LABELS = {
  user: tr('tuya', 'yours'),
  auto: tr('automática', 'automatic'),
  tampered: tr('alterada', 'tampered'),
  'double-spend': tr('doble gasto', 'double spend')
};

function describeStatus(trace, peerCount) {
  if (trace.confirmations > 0) {
    return tr(`confirmada (${trace.confirmations})`, `confirmed (${trace.confirmations})`);
  }
  if (trace.httpStatus && trace.httpStatus >= 400) {
    const reason = Object.values(trace.refusals)[0];
    return `HTTP ${trace.httpStatus} · ${REFUSAL_LABELS[reason] || reason || ''}`;
  }
  if (trace.reachedPeerIds.length === 0 && Object.keys(trace.refusals).length > 0) {
    return REFUSAL_LABELS[Object.values(trace.refusals)[0]] || tr('rechazada', 'refused');
  }
  return tr(`en ${trace.reachedPeerIds.length}/${peerCount} mempools`, `in ${trace.reachedPeerIds.length}/${peerCount} mempools`);
}

// The chosen peer's view of the accounts and its mempool, and how the latest transactions spread
export class MempoolView {
  constructor({ headingElement, accountsElement, mempoolElement, conflictsElement, propagationElement }) {
    Object.assign(this, { headingElement, accountsElement, mempoolElement, conflictsElement, propagationElement });
  }

  render(snapshot) {
    const ledger = snapshot.ledger;
    const focus = ledger.focus;
    const onlineCount = snapshot.peers.filter((peer) => peer.isOnline).length;
    if (!focus) {
      this.headingElement.textContent = tr('Elige un peer activo para ver su estado.', 'Choose an active peer to see its state.');
      return;
    }
    this.headingElement.textContent = tr(
      `Lo que sabe ${focus.peerId}: cadena hasta el bloque ${focus.height}, ${focus.mempool.length} ${focus.mempool.length === 1 ? 'transacción pendiente' : 'transacciones pendientes'}`,
      `What ${focus.peerId} knows: chain up to block ${focus.height}, ${focus.mempool.length} pending ${focus.mempool.length === 1 ? 'transaction' : 'transactions'}`
    );
    this.accountsElement.replaceChildren(createTable(
      [tr('Cuenta', 'Account'), tr('Dirección', 'Address'), tr('Saldo', 'Balance'), 'Nonce', tr('Pendientes', 'Pending')],
      focus.accounts.map((account) => [account.terminalId, shortHash(account.address, 12), formatCoins(account.balance, ledger.coin), String(account.nonce), account.pendingCount ? String(account.pendingCount) : ''])
    ));
    this.mempoolElement.replaceChildren(focus.mempool.length === 0
      ? createElement('p', 'panel-hint', tr('Mempool vacía.', 'Empty mempool.'))
      : createTable(
        ['txid', tr('De → a', 'From → to'), tr('Cantidad', 'Amount'), tr('Comisión', 'Fee'), 'Nonce', tr('Llegó', 'Arrived')],
        focus.mempool.map((entry) => [shortHash(entry.txid, 10), `${entry.fromTerminalId} → ${entry.toTerminalId}`, formatCoins(entry.amount, ledger.coin), formatCoins(entry.fee, ledger.coin), String(entry.nonce), formatSimulatedTime(entry.receivedAt)])
      ));
    this.conflictsElement.replaceChildren(focus.conflicts.length === 0
      ? createElement('p', 'panel-hint', tr('Ningún doble gasto detectado por este peer.', 'No double spend detected by this peer.'))
      : createElement('ul', 'event-list'));
    for (const conflict of focus.conflicts.slice().reverse()) {
      this.conflictsElement.firstChild.appendChild(createElement('li', '', tr(
        `${formatSimulatedTime(conflict.time)} · conserva ${shortHash(conflict.keptTxid, 8)} (llegó antes) y rechaza ${shortHash(conflict.refusedTxid, 8)}`,
        `${formatSimulatedTime(conflict.time)} · keeps ${shortHash(conflict.keptTxid, 8)} (arrived first) and refuses ${shortHash(conflict.refusedTxid, 8)}`
      )));
    }
    const traces = ledger.transactions.slice().reverse();
    this.propagationElement.replaceChildren(traces.length === 0
      ? createElement('p', 'panel-hint', tr('Envía una transacción desde la pestaña «Cartera».', 'Send a transaction from the “Wallet” tab.'))
      : createTable(
        ['txid', tr('Pago', 'Payment'), tr('Tipo', 'Kind'), tr('Entra por', 'Enters at'), tr('Mensajes', 'Messages'), tr('Duplicados', 'Duplicates'), 'p50 / p100', tr('Estado', 'Status')],
        traces.map((trace) => [
          shortHash(trace.txid, 8),
          `${trace.fromTerminalId} → ${trace.toTerminalId} · ${formatInteger(trace.amount)} + ${formatInteger(trace.fee)}`,
          KIND_LABELS[trace.kind] || trace.kind,
          trace.clientTerminalId ? `${trace.originPeerId} (HTTP/3)` : trace.originPeerId,
          String(trace.messages),
          String(trace.duplicates),
          trace.spreadAllMs === null ? '—' : `${formatNumber(trace.spreadHalfMs, 0)} / ${formatNumber(trace.spreadAllMs, 0)} ms`,
          describeStatus(trace, onlineCount)
        ])
      ));
  }
}
