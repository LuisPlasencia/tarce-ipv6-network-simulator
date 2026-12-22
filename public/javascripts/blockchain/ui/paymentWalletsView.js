import { tr } from '../../i18n/language.js';
import { createElement } from './domHelpers.js';
import { formatInteger } from './blockchainFormat.js';
import { hasLostToTwin, isPaymentRefused } from '../engine/paymentStages.js';

function createWalletCard() {
  const card = createElement('div', 'wallet-card');
  card.append(createElement('span', 'wallet-card-role'), createElement('strong', 'wallet-card-balance'), createElement('span', 'wallet-card-change'));
  return card;
}

// The three wallets a payment touches (payer, payee and miner), with what is about to change in each: the money
// only moves when the block is sealed
export class PaymentWalletsView {
  constructor(containerElement) {
    this.cards = [createWalletCard(), createWalletCard(), createWalletCard()];
    this.note = createElement('p', 'panel-hint wallet-cards-note');
    const row = createElement('div', 'wallet-cards');
    row.append(...this.cards);
    containerElement.replaceChildren(row, this.note);
    this.row = row;
    this.reset();
  }

  reset() {
    this.row.hidden = true;
    this.note.hidden = false;
    this.note.textContent = tr('Al enviar un pago verás aquí el monedero de quien paga, de quien cobra y de quien mina.', 'When you send a payment, the wallets of the payer, the payee and the miner will show here.');
  }

  render(snapshot) {
    const ledger = snapshot.ledger;
    const journey = ledger.paymentJourney;
    if (!journey) return;
    this.row.hidden = false;
    this.note.hidden = true;
    const balanceByTerminal = new Map(ledger.balances.map(({ terminalId, balance }) => [terminalId, balance]));
    const block = journey.inclusion.block;
    const isCancelled = isPaymentRefused(journey) || hasLostToTwin(journey);
    const describeChange = (amount, doneText) => {
      if (isCancelled) return { text: tr('no se mueve nada', 'nothing moves'), state: 'none' };
      const signedAmount = `${amount > 0 ? '+' : '−'}${formatInteger(Math.abs(amount))}`;
      return block ? { text: `${signedAmount} ${doneText}`, state: amount > 0 ? 'in' : 'out' } : { text: `${signedAmount} ${tr('pendiente', 'pending')}`, state: 'pending' };
    };
    this.updateCard(this.cards[0], tr('Paga', 'Payer'), journey.fromTerminalId, balanceByTerminal, describeChange(-(journey.amount + journey.fee), tr('pagado', 'paid')));
    this.updateCard(this.cards[1], tr('Cobra', 'Payee'), journey.toTerminalId, balanceByTerminal, describeChange(journey.amount, tr('cobrado', 'received')));
    this.updateMinerCard(ledger, journey, balanceByTerminal);
  }

  updateMinerCard(ledger, journey, balanceByTerminal) {
    const block = journey.inclusion.block;
    this.cards[2].hidden = !journey.hasMining;
    if (!journey.hasMining) return;
    if (!block) {
      this.updateCard(this.cards[2], tr('Mina:', 'Miner:'), tr('quien gane', 'whoever wins'), balanceByTerminal, { text: tr(`+${ledger.parameters.reward} y comisiones`, `+${ledger.parameters.reward} and fees`), state: 'pending' });
      return;
    }
    const minedBlock = ledger.blocks.find((candidate) => candidate.hash === block.hash);
    const change = { text: `+${formatInteger(minedBlock ? minedBlock.reward + minedBlock.fees : block.reward)} ${tr('ganado', 'earned')}`, state: 'in' };
    this.updateCard(this.cards[2], tr('Mina', 'Miner'), block.minerPeerId, balanceByTerminal, change);
  }

  updateCard(card, role, terminalId, balanceByTerminal, change) {
    const [roleElement, balanceElement, changeElement] = card.children;
    roleElement.textContent = `${role} ${terminalId}`;
    const balance = balanceByTerminal.get(terminalId);
    const balanceText = balance === undefined ? '?' : `${formatInteger(balance)} TRC`;
    if (balanceElement.textContent !== balanceText) balanceElement.textContent = balanceText;
    changeElement.textContent = change.text;
    changeElement.className = `wallet-card-change is-${change.state}`;
  }
}
