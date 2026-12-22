import { tr } from '../../i18n/language.js';
import { createElement, createSelectOption } from './domHelpers.js';
import { formatCoins, shortHash } from './blockchainFormat.js';

function describeRole(peer) {
  if (peer?.isCrashed) return tr('apagado', 'switched off');
  return peer?.isOnline ? tr('peer', 'peer') : tr('cliente ligero', 'light client');
}

function signatureLine(label, value, className = 'signature-value') {
  const line = createElement('div', 'signature-line');
  line.append(createElement('span', 'signature-label', label), createElement('code', className, value));
  return line;
}

// Wallet controls: who pays whom, the signature just produced and the background payment rate
export class WalletPanel {
  constructor({ fromSelect, toSelect, amountInput, feeInput, tamperInput, sendButton, doubleSpendButton, balanceElement, signatureElement, rateInput, rateOutput, modeSelect, onCommand }) {
    Object.assign(this, { fromSelect, toSelect, amountInput, feeInput, tamperInput, balanceElement, signatureElement, rateInput, rateOutput, modeSelect });
    this.roleSignature = '';
    sendButton.addEventListener('click', () => onCommand({ action: 'send-transaction', transaction: { ...this.readForm(), tamper: tamperInput.checked } }));
    doubleSpendButton.addEventListener('click', () => {
      const form = this.readForm();
      const secondRecipientId = [...toSelect.options].map((option) => option.value).find((terminalId) => terminalId !== form.fromTerminalId && terminalId !== form.toTerminalId);
      onCommand({ action: 'double-spend', transaction: { fromTerminalId: form.fromTerminalId, firstRecipientId: form.toTerminalId, secondRecipientId, amount: form.amount, fee: form.fee } });
    });
    const describeRate = () => {
      const rate = Number(rateInput.value);
      rateOutput.textContent = rate === 0 ? tr('apagadas', 'off') : tr(`${rate} por minuto`, `${rate} per minute`);
      return rate;
    };
    rateInput.addEventListener('input', describeRate);
    rateInput.addEventListener('change', () => onCommand({ action: 'set-transaction-rate', transactionsPerMinute: describeRate() }));
    modeSelect.addEventListener('change', () => onCommand({ action: 'set-broadcast-mode', mode: modeSelect.value }));
    fromSelect.addEventListener('change', () => this.avoidSelfPayment());
    this.describeRate = describeRate;
  }

  readForm() {
    return {
      fromTerminalId: this.fromSelect.value,
      toTerminalId: this.toSelect.value,
      amount: Math.max(1, Math.round(Number(this.amountInput.value) || 1)),
      fee: Math.max(0, Math.round(Number(this.feeInput.value) || 0))
    };
  }

  avoidSelfPayment() {
    if (this.toSelect.value === this.fromSelect.value) {
      this.toSelect.value = [...this.toSelect.options].find((option) => option.value !== this.fromSelect.value).value;
    }
  }

  reset(ledgerSettings) {
    this.rateInput.value = String(ledgerSettings.transactionsPerMinute || 0);
    this.describeRate();
    this.modeSelect.value = ledgerSettings.broadcastMode || 'chord';
    this.tamperInput.checked = false;
    this.roleSignature = '';
    this.signatureElement.replaceChildren(createElement('p', 'panel-hint', tr('Aquí verás la firma de la próxima transacción que envíes.', 'The signature of the next transaction you send will appear here.')));
  }

  render(snapshot) {
    const ledger = snapshot.ledger;
    const peerById = new Map(snapshot.peers.map((peer) => [peer.peerId, peer]));
    const roleSignature = snapshot.peers.map((peer) => `${peer.peerId}${peer.isOnline ? '+' : '-'}${peer.isCrashed ? 'x' : ''}`).join(',');
    if (roleSignature !== this.roleSignature) {
      this.roleSignature = roleSignature;
      this.fillTerminalSelect(this.fromSelect, ledger.wallets, peerById, 'ET4');
      this.fillTerminalSelect(this.toSelect, ledger.wallets, peerById, 'ET7');
      this.skipCrashedPayer(peerById);
      this.avoidSelfPayment();
    }
    const account = ledger.focus?.accounts.find((candidate) => candidate.terminalId === this.fromSelect.value);
    this.balanceElement.textContent = account
      ? tr(`Saldo según ${ledger.focus.peerId}: ${formatCoins(account.balance, ledger.coin)} · nonce ${account.nonce}`, `Balance according to ${ledger.focus.peerId}: ${formatCoins(account.balance, ledger.coin)} · nonce ${account.nonce}`)
      : '';
    if (ledger.lastSigned && ledger.lastSigned.txid !== this.renderedSignatureTxid) {
      this.renderedSignatureTxid = ledger.lastSigned.txid;
      this.renderSignature(ledger.lastSigned, ledger.coin);
    }
  }

  // A terminal that is switched off cannot sign or send anything, but it can still be paid
  skipCrashedPayer(peerById) {
    for (const option of this.fromSelect.options) option.disabled = Boolean(peerById.get(option.value)?.isCrashed);
    if (this.fromSelect.selectedOptions[0]?.disabled) {
      this.fromSelect.value = [...this.fromSelect.options].find((option) => !option.disabled)?.value ?? '';
    }
  }

  fillTerminalSelect(select, wallets, peerById, defaultTerminalId) {
    const previousValue = select.value || defaultTerminalId;
    select.replaceChildren(...wallets.map(({ terminalId }) => createSelectOption(terminalId, `${terminalId} (${describeRole(peerById.get(terminalId))})`)));
    select.value = previousValue;
  }

  renderSignature(signed, coin) {
    const pathText = {
      peer: tr(`Su propio peer (${signed.terminalId}) la comprueba y la difunde.`, `Its own peer (${signed.terminalId}) checks it and broadcasts it.`),
      'light-client': tr(`Cliente ligero: POST /tx por HTTP/3 al peer más cercano, ${signed.gatewayPeerIds[0]}.`, `Light client: POST /tx over HTTP/3 to the nearest peer, ${signed.gatewayPeerIds[0]}.`),
      'double-spend': tr(`Doble gasto: dos transacciones con el mismo nonce, a ${signed.gatewayPeerIds.join(' y ')} a la vez.`, `Double spend: two transactions with the same nonce, to ${signed.gatewayPeerIds.join(' and ')} at once.`)
    }[signed.path];
    const lines = [
      createElement('h3', 'panel-heading', tr(`Firma de ${signed.terminalId} (nonce ${signed.nonce})`, `Signature by ${signed.terminalId} (nonce ${signed.nonce})`)),
      signatureLine(tr('Mensaje firmado', 'Signed message'), signed.signingMessage),
      signatureLine('SHA-256', signed.signingHash),
      signatureLine('r', signed.signature.r),
      signatureLine('s', signed.signature.s),
      signatureLine(tr('Clave pública', 'Public key'), signed.publicKey),
      signatureLine('txid', signed.txid),
      createElement('p', 'panel-hint', pathText)
    ];
    if (signed.tampered) {
      lines.push(createElement('p', 'signature-warning', tr(
        `Se ha enviado con ${formatCoins(signed.sentAmount, coin)}, pero la firma cubre otra cantidad: el peer la rechazará (400).`,
        `It was sent with ${formatCoins(signed.sentAmount, coin)}, but the signature covers another amount: the peer will reject it (400).`
      )));
    }
    if (signed.twinTxid) {
      lines.push(createElement('p', 'panel-hint', tr(`Gemela con el mismo nonce: ${shortHash(signed.twinTxid, 16)}`, `Twin with the same nonce: ${shortHash(signed.twinTxid, 16)}`)));
    }
    this.signatureElement.replaceChildren(...lines);
  }
}
