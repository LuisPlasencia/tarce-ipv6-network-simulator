import { tr } from '../../i18n/language.js';
import { createElement, createTable, createStatTile } from './domHelpers.js';
import { formatCoins, formatPercent, formatSimulatedTime } from './blockchainFormat.js';

const PHASE_LABELS = {
  racing: tr('carrera en secreto', 'secret race'),
  published: tr('rama secreta publicada', 'secret branch published'),
  success: tr('éxito: el pago al comerciante desaparece', 'success: the payment to the merchant disappears'),
  'gave-up': tr('abandonado (demasiado atrás)', 'abandoned (too far behind)'),
  overtaken: tr('fracaso: la red le adelantó', 'failure: the network overtook it'),
  'no-funds': tr('sin saldo suficiente', 'not enough balance')
};

const STRATEGY_LABELS = {
  honest: tr('honesta', 'honest'),
  selfish: tr('egoísta', 'selfish'),
  'double-spend': tr('doble gasto', 'double spend')
};

function blockRow(label, count, className) {
  const row = createElement('div', 'race-row');
  row.appendChild(createElement('span', 'race-label', label));
  const blocks = createElement('span', 'race-blocks');
  for (let index = 0; index < count; index += 1) blocks.appendChild(createElement('span', `race-block ${className}`));
  blocks.appendChild(createElement('span', 'race-count', String(count)));
  row.appendChild(blocks);
  return row;
}

// State of the attacks of level 6, next to what theory predicts
export class AttackView {
  constructor({ hashrateElement, doubleSpendElement, selfishElement, eclipseElement }) {
    Object.assign(this, { hashrateElement, doubleSpendElement, selfishElement, eclipseElement });
  }

  render(snapshot, { selectedConfirmations }) {
    const ledger = snapshot.ledger;
    const attack = ledger.attack;
    if (!attack) return;
    this.renderHashrate(attack, selectedConfirmations);
    this.renderDoubleSpend(attack, ledger.coin);
    this.renderSelfish(attack);
    this.renderEclipse(attack, ledger);
  }

  renderHashrate(attack, selectedConfirmations) {
    const theoryRows = attack.theory.catchUpByConfirmations.map((probability, confirmations) => [String(confirmations), formatPercent(probability, 1)]);
    const table = createTable([tr('Confirmaciones z', 'Confirmations z'), tr('P(el atacante alcanza)', 'P(attacker catches up)')], theoryRows.slice(1));
    const highlighted = table.tBodies[0].rows[selectedConfirmations - 1];
    if (highlighted) highlighted.classList.add('is-selected');
    this.hashrateElement.replaceChildren(
      createElement('p', '', tr(
        `${attack.attackerPeerId} tiene el ${formatPercent(attack.actualShare, 1)} del hash rate (${attack.miner.hashrate} H/s). Estrategia: ${STRATEGY_LABELS[attack.miner.strategy]}.`,
        `${attack.attackerPeerId} has ${formatPercent(attack.actualShare, 1)} of the hash rate (${attack.miner.hashrate} H/s). Strategy: ${STRATEGY_LABELS[attack.miner.strategy]}.`
      )),
      table,
      createElement('p', 'panel-hint', tr(
        'Fórmula de Nakamoto (sección 11 del artículo de Bitcoin): probabilidad de alcanzar desde z bloques de desventaja si el atacante nunca se rinde. Con el 50 % o más, siempre acaba alcanzando.',
        'Nakamoto\'s formula (section 11 of the Bitcoin paper): probability of catching up from z blocks behind if the attacker never gives up. With 50 % or more, it always catches up eventually.'
      ))
    );
  }

  renderDoubleSpend(attack, coin) {
    const parts = [];
    const current = attack.doubleSpend;
    if (current) {
      parts.push(
        createElement('p', '', tr(
          `${attack.attackerPeerId} paga ${formatCoins(current.amount, coin)} a ${attack.merchantPeerId} en público y mina en secreto una rama donde ese dinero va a ${attack.accompliceTerminalId}. Fase: ${PHASE_LABELS[current.phase]}.`,
          `${attack.attackerPeerId} pays ${formatCoins(current.amount, coin)} to ${attack.merchantPeerId} in public and secretly mines a branch where that money goes to ${attack.accompliceTerminalId}. Phase: ${PHASE_LABELS[current.phase]}.`
        )),
        blockRow(tr('Cadena pública', 'Public chain'), current.publicLength, 'is-public'),
        blockRow(tr('Rama secreta', 'Secret branch'), current.privateLength, 'is-private'),
        createElement('p', 'panel-hint', current.merchantAccepted
          ? tr(`El comerciante ya ha visto ${current.merchantConfirmations} confirmaciones y ha entregado la mercancía: si la rama secreta pasa a ser más larga, se publica.`, `The merchant has seen ${current.merchantConfirmations} confirmations and has delivered the goods: if the secret branch gets longer, it is published.`)
          : tr(`El comerciante espera ${current.confirmationsRequired} confirmaciones (lleva ${current.merchantConfirmations}). El atacante se rinde si se queda ${current.giveUpDeficit} bloques atrás.`, `The merchant waits for ${current.confirmationsRequired} confirmations (it has ${current.merchantConfirmations}). The attacker gives up if it falls ${current.giveUpDeficit} blocks behind.`))
      );
    } else {
      parts.push(createElement('p', 'panel-hint', tr('Lanza un doble gasto desde la pestaña «Ataques».', 'Launch a double spend from the “Attacks” tab.')));
    }
    if (attack.history.length > 0) {
      const successes = attack.history.filter((result) => result.outcome === 'success').length;
      parts.push(
        createElement('h4', 'panel-heading', tr(`Intentos: ${successes} de ${attack.history.length} con éxito`, `Attempts: ${successes} of ${attack.history.length} successful`)),
        createTable(
          [tr('Cuota', 'Share'), 'z', tr('Resultado', 'Outcome'), tr('Pública / secreta', 'Public / secret'), tr('Duración', 'Duration')],
          attack.history.slice().reverse().map((result) => [
            formatPercent(result.attackerShare), String(result.confirmations), PHASE_LABELS[result.outcome] || result.outcome,
            `${result.publicLength} / ${result.privateLength}`, formatSimulatedTime(result.finishedAt - result.startedAt)
          ])
        )
      );
    }
    this.doubleSpendElement.replaceChildren(...parts);
  }

  renderSelfish(attack) {
    const selfish = attack.selfish;
    const thresholds = attack.theory.selfishThresholds;
    const tiles = createElement('div', 'stats-grid');
    tiles.append(
      createStatTile(tr('Cuota de hash rate', 'Hash rate share'), formatPercent(attack.actualShare, 1)),
      createStatTile(tr('Cuota de bloques en la cadena', 'Share of blocks on the chain'), selfish?.share === null || !selfish ? '—' : formatPercent(selfish.share, 1), selfish ? tr(`${selfish.attackerBlocks} de ${selfish.totalBlocks} desde el bloque ${selfish.startHeight}`, `${selfish.attackerBlocks} of ${selfish.totalBlocks} since block ${selfish.startHeight}`) : ''),
      createStatTile(tr('Teoría (γ = 0)', 'Theory (γ = 0)'), attack.theory.selfishRevenueGammaZero === null ? '—' : formatPercent(Math.max(0, attack.theory.selfishRevenueGammaZero), 1)),
      createStatTile(tr('Bloques retenidos ahora', 'Blocks withheld now'), String(attack.miner.privateBlockCount), selfish?.isTie ? tr('empate: carrera abierta', 'tie: open race') : '')
    );
    this.selfishElement.replaceChildren(
      tiles,
      createElement('p', 'panel-hint', tr(
        `Compensa por encima de ${formatPercent(thresholds.gammaZero, 1)} del hash rate si nadie honesto mina sobre sus bloques en un empate (γ = 0), y por encima de ${formatPercent(thresholds.gammaHalf, 1)} si lo hace la mitad (γ = ½). Por debajo, pierde más de lo que gana.`,
        `It pays off above ${formatPercent(thresholds.gammaZero, 1)} of the hash rate if no honest miner builds on its blocks in a tie (γ = 0), and above ${formatPercent(thresholds.gammaHalf, 1)} if half of them do (γ = ½). Below that, it loses more than it gains.`
      ))
    );
  }

  renderEclipse(attack, ledger) {
    const eclipse = attack.eclipse;
    if (!eclipse) {
      this.eclipseElement.replaceChildren(createElement('p', 'panel-hint', tr('Elige una víctima y lanza el eclipse desde la pestaña «Ataques».', 'Choose a victim and launch the eclipse from the “Attacks” tab.')));
      return;
    }
    const victimTip = ledger.peerTips.find((tip) => tip.peerId === eclipse.victimPeerId);
    const joined = eclipse.sybils.filter((sybil) => sybil.hasJoined).length;
    const tiles = createElement('div', 'stats-grid');
    tiles.append(
      createStatTile(tr('Sybils en el anillo', 'Sybils on the ring'), `${joined}/${eclipse.sybils.length}`, eclipse.refusedCount > 0 ? tr(`${eclipse.refusedCount} rechazados: ID repetido`, `${eclipse.refusedCount} refused: repeated ID`) : ''),
      createStatTile(tr('Direcciones probadas', 'Addresses tried'), String(eclipse.addressesTried), tr('dentro de un solo /64', 'within a single /64')),
      createStatTile(tr('Fingers de la víctima en manos del atacante', 'Victim fingers held by the attacker'), `${eclipse.controlledFingers}/${eclipse.fingerCount}`),
      createStatTile(tr('Sucesores en manos del atacante', 'Successors held by the attacker'), `${eclipse.controlledSuccessors}/${eclipse.successorCount}`, eclipse.isPredecessorControlled ? tr('y también el predecesor', 'and the predecessor too') : ''),
      createStatTile(tr('Altura de la víctima', 'Victim height'), victimTip ? String(victimTip.height) : '—', tr(`red: ${ledger.bestHeight}`, `network: ${ledger.bestHeight}`))
    );
    const sybilTable = createTable(
      ['Sybil', 'ID', tr('Dirección IPv6', 'IPv6 address'), tr('Posición buscada', 'Wanted position'), tr('Estado', 'Status')],
      eclipse.sybils.map((sybil) => [sybil.peerId, `#${sybil.chordId}`, sybil.address, `#${sybil.targetPosition}`, sybil.hasJoined ? tr('en el anillo', 'on the ring') : tr('rechazado', 'refused')])
    );
    const scroller = createElement('div', 'table-scroll');
    scroller.appendChild(sybilTable);
    this.eclipseElement.replaceChildren(
      createElement('p', '', eclipse.idFromPrefixOnly
        ? tr(`Mitigación activa: el ID solo depende del prefijo /64, así que todas las direcciones del atacante caen en la misma posición y el anillo rechaza las repetidas. ${eclipse.victimPeerId} sigue conectado a peers honestos.`, `Mitigation on: the ID only depends on the /64 prefix, so all the attacker's addresses land on the same position and the ring refuses the repeated ones. ${eclipse.victimPeerId} stays connected to honest peers.`)
        : tr(`El atacante probó direcciones de su /64 hasta que H(IPv6 ‖ puerto) cayó justo alrededor de ${eclipse.victimPeerId} (#${eclipse.victimChordId}). Sus Sybils no reenvían nada: la víctima deja de recibir bloques y transacciones.`, `The attacker tried addresses of its /64 until H(IPv6 ‖ port) landed right around ${eclipse.victimPeerId} (#${eclipse.victimChordId}). Its Sybils forward nothing: the victim stops receiving blocks and transactions.`)),
      tiles,
      scroller
    );
  }
}
