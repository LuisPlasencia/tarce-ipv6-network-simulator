import { tr } from '../../i18n/language.js';
import { formatInteger } from './blockchainFormat.js';
import { stageLabel } from './paymentStageLabels.js';
import { PAYMENT_STAGES, hasLostToTwin, hasReachedEveryPeer, isPaymentRefused } from '../engine/paymentStages.js';

export const STAGE_STATES = { DONE: 'done', ACTIVE: 'active', WAITING: 'waiting', FAILED: 'failed' };

function describeRefusal(status, verdict) {
  if (status === 400 || verdict === 'invalid-signature') return tr('la firma no corresponde a lo que dice el pago (lo alteraste por el camino)', 'the signature does not match what the payment says (you altered it on the way)');
  if (status === 409 || verdict === 'double-spend-conflict') return tr('ya conoce otro pago tuyo con el mismo nonce (doble gasto)', 'it already knows another payment of yours with the same nonce (double spend)');
  return tr('no cuadra con tu saldo o con tu nonce', 'it does not fit your balance or your nonce');
}

function signStage(journey, coin) {
  return {
    state: STAGE_STATES.DONE,
    title: stageLabel(PAYMENT_STAGES.SIGNED),
    text: tr(
      `${journey.fromTerminalId} firma con su clave privada: ${formatInteger(journey.amount)} ${coin} para ${journey.toTerminalId}, comisión ${journey.fee}, nonce ${journey.nonce}. Cualquiera puede comprobar la firma con su clave pública.`,
      `${journey.fromTerminalId} signs with its private key: ${formatInteger(journey.amount)} ${coin} to ${journey.toTerminalId}, fee ${journey.fee}, nonce ${journey.nonce}. Anyone can check the signature with its public key.`
    )
  };
}

function handoverStage(journey) {
  const firstRefusal = Object.values(journey.refusals)[0];
  if (journey.path === 'double-spend') {
    return {
      state: STAGE_STATES.DONE,
      title: tr('Entregado x2', 'Delivered x2'),
      text: tr(
        `Mandas dos pagos con el mismo nonce a la vez, a ${journey.gatewayPeerIds.join(' y ')}: uno a ${journey.toTerminalId} y otro a ${journey.twin?.toTerminalId ?? '—'}. Solo uno podrá entrar en la cadena.`,
        `You send two payments with the same nonce at once, to ${journey.gatewayPeerIds.join(' and ')}: one to ${journey.toTerminalId} and another to ${journey.twin?.toTerminalId ?? '—'}. Only one can make it into the chain.`
      )
    };
  }
  if (journey.path === 'peer') {
    return {
      state: STAGE_STATES.DONE,
      title: stageLabel(PAYMENT_STAGES.HANDED_OVER),
      text: tr(`${journey.fromTerminalId} es un peer: lo comprueba, lo guarda en su mempool y lo difunde él mismo.`, `${journey.fromTerminalId} is a peer: it checks it, keeps it in its mempool and spreads it itself.`)
    };
  }
  const gatewayPeerId = journey.gatewayPeerIds[0];
  if (journey.httpStatus >= 400) {
    return {
      state: STAGE_STATES.FAILED,
      title: tr(`Rechazado (${journey.httpStatus})`, `Refused (${journey.httpStatus})`),
      text: tr(`${gatewayPeerId} lo rechaza: ${describeRefusal(journey.httpStatus, firstRefusal)}.`, `${gatewayPeerId} refuses it: ${describeRefusal(journey.httpStatus, firstRefusal)}.`)
    };
  }
  return {
    state: journey.httpStatus ? STAGE_STATES.DONE : STAGE_STATES.ACTIVE,
    title: stageLabel(PAYMENT_STAGES.HANDED_OVER),
    text: tr(
      `${journey.fromTerminalId} es un cliente ligero: lo envía por HTTP/3 a ${gatewayPeerId}, el peer más cercano${journey.httpStatus ? ` (${journey.httpStatus} Accepted)` : ''}.`,
      `${journey.fromTerminalId} is a light client: it sends it over HTTP/3 to ${gatewayPeerId}, the closest peer${journey.httpStatus ? ` (${journey.httpStatus} Accepted)` : ''}.`
    )
  };
}

function mempoolStage(journey, isRefused) {
  if (isRefused) {
    return { state: STAGE_STATES.FAILED, title: stageLabel(PAYMENT_STAGES.MEMPOOLS), text: tr('Ningún peer honesto guarda ni reenvía un pago inválido.', 'No honest peer keeps or forwards an invalid payment.') };
  }
  const isEverywhere = journey.reachedPeerCount >= journey.onlinePeerCount;
  const splitText = journey.path === 'double-spend' && !isEverywhere
    ? tr(' Los demás guardan el otro pago: la red queda dividida hasta que un bloque decida.', ' The others keep the other payment: the network stays split until a block decides.')
    : '';
  return {
    state: hasReachedEveryPeer(journey) || journey.inclusion.block ? STAGE_STATES.DONE : STAGE_STATES.ACTIVE,
    title: stageLabel(PAYMENT_STAGES.MEMPOOLS),
    text: tr(
      `Está en ${journey.reachedPeerCount} de ${journey.onlinePeerCount} peers. Cada uno comprueba firma, saldo y nonce antes de guardarlo y reenviarlo.${splitText}`,
      `It is on ${journey.reachedPeerCount} of ${journey.onlinePeerCount} peers. Each one checks signature, balance and nonce before keeping and forwarding it.${splitText}`
    ),
    progress: journey.reachedPeerCount / Math.max(1, journey.onlinePeerCount)
  };
}

function candidateStage(journey, isRefused, lostToTwin, candidateMinerIds) {
  const title = stageLabel(PAYMENT_STAGES.PICKED);
  if (isRefused || lostToTwin) return { state: STAGE_STATES.FAILED, title, text: tr('Nunca entrará en un bloque.', 'It will never enter a block.') };
  if (journey.inclusion.block) {
    return { state: STAGE_STATES.DONE, title, text: tr(`Su comisión de ${journey.fee} hizo que un minero lo metiera en su bloque.`, `Its fee of ${journey.fee} made a miner put it in its block.`) };
  }
  if (!journey.hasMining) {
    return { state: STAGE_STATES.WAITING, title, text: tr('En este nivel nadie mina: se queda en las mempools sin confirmar. En el nivel 4 un minero lo metería en un bloque.', 'Nobody mines in this level: it stays in the mempools, unconfirmed. In level 4 a miner would put it in a block.') };
  }
  if (candidateMinerIds.length > 0) {
    return { state: STAGE_STATES.ACTIVE, title, text: tr(`Lo llevan en su bloque candidato ${candidateMinerIds.join(', ')}. Compiten probando nonces: el primero que acierte sella el suyo y los demás tiran el que tenían.`, `${candidateMinerIds.join(', ')} carry it in their candidate block. They compete by trying nonces: the first to succeed seals its own and the others throw theirs away.`) };
  }
  return { state: STAGE_STATES.ACTIVE, title, text: tr('Espera turno: los mineros llenan sus bloques con las comisiones más altas primero (8 por bloque).', 'Waiting its turn: miners fill their blocks with the highest fees first (8 per block).') };
}

function minedStage(journey, coin, lostToTwin) {
  const title = stageLabel(PAYMENT_STAGES.SEALED);
  const block = journey.inclusion.block;
  if (lostToTwin) {
    return { state: STAGE_STATES.FAILED, title, text: tr(`Ganó el otro pago, el de ${journey.twin.toTerminalId}, en el bloque #${journey.twin.inclusion.block.height}. Este ya es un doble gasto y ningún peer lo aceptará.`, `The other payment, to ${journey.twin.toTerminalId}, won in block #${journey.twin.inclusion.block.height}. This one is now a double spend and no peer will accept it.`) };
  }
  if (block) {
    return {
      state: STAGE_STATES.DONE,
      title,
      text: tr(
        `Bloque #${block.height}, minado por ${block.minerPeerId}. Ese minero cobra tu comisión (${journey.fee} ${coin}) junto con las demás y ${block.reward} ${coin} nuevos de recompensa.`,
        `Block #${block.height}, mined by ${block.minerPeerId}. That miner collects your fee (${journey.fee} ${coin}) along with the others and ${block.reward} new ${coin} as reward.`
      )
    };
  }
  if (journey.inclusion.staleCount > 0) {
    return { state: STAGE_STATES.ACTIVE, title, text: tr('Entró en un bloque que quedó huérfano: no cuenta, y vuelve a esperar a otro bloque.', 'It entered a block that went stale: that does not count, so it waits for another block.') };
  }
  return { state: STAGE_STATES.WAITING, title, text: tr('Hasta que un minero encuentre un hash válido, nada es definitivo.', 'Until a miner finds a valid hash, nothing is final.') };
}

function confirmationsStage(journey) {
  const block = journey.inclusion.block;
  const required = journey.settledConfirmations;
  const title = stageLabel(PAYMENT_STAGES.CONFIRMED);
  if (!block) return { state: STAGE_STATES.WAITING, title, text: tr('Cada bloque nuevo encima de su bloque es una confirmación más.', 'Each new block on top of its block is one more confirmation.') };
  const confirmations = Math.min(block.confirmations, required);
  return {
    state: block.confirmations >= required ? STAGE_STATES.DONE : STAGE_STATES.ACTIVE,
    title,
    text: block.confirmations >= required
      ? tr(`Tiene ${block.confirmations}: para deshacerlo, alguien tendría que rehacer el trabajo de todos esos bloques más rápido que el resto de la red.`, `It has ${block.confirmations}: to undo it, someone would have to redo the work of all those blocks faster than the rest of the network.`)
      : tr(`Lleva ${confirmations} de ${required}. Cuantos más bloques encima, más caro sería deshacerlo.`, `${confirmations} of ${required} so far. The more blocks on top, the costlier it would be to undo.`),
    progress: confirmations / required
  };
}

function balanceStage(journey, coin) {
  const title = stageLabel(PAYMENT_STAGES.PAID);
  if (!journey.inclusion.block) {
    return { state: STAGE_STATES.WAITING, title, text: tr(`Los saldos no cambian hasta que el pago está en un bloque de la cadena. Ahora: ${journey.fromTerminalId} ${formatInteger(journey.balances.from)}, ${journey.toTerminalId} ${formatInteger(journey.balances.to)} ${coin}.`, `Balances do not change until the payment is in a block of the chain. Now: ${journey.fromTerminalId} ${formatInteger(journey.balances.from)}, ${journey.toTerminalId} ${formatInteger(journey.balances.to)} ${coin}.`) };
  }
  return {
    state: STAGE_STATES.DONE,
    title,
    text: tr(
      `${journey.fromTerminalId} pagó ${formatInteger(journey.amount + journey.fee)} (importe + comisión) y ${journey.toTerminalId} recibió ${formatInteger(journey.amount)}. Saldos ahora, con todos sus movimientos: ${journey.fromTerminalId} ${formatInteger(journey.balances.from)} ${coin}, ${journey.toTerminalId} ${formatInteger(journey.balances.to)} ${coin}.`,
      `${journey.fromTerminalId} paid ${formatInteger(journey.amount + journey.fee)} (amount + fee) and ${journey.toTerminalId} received ${formatInteger(journey.amount)}. Balances now, with all their movements: ${journey.fromTerminalId} ${formatInteger(journey.balances.from)} ${coin}, ${journey.toTerminalId} ${formatInteger(journey.balances.to)} ${coin}.`
    )
  };
}

// The seven stages of a payment with their state and explanation, in the order of PAYMENT_STAGES
export function describeJourneyStages(journey, coin, candidateMinerIds) {
  const isRefused = isPaymentRefused(journey);
  const lostToTwin = hasLostToTwin(journey);
  const stages = [
    { key: PAYMENT_STAGES.SIGNED, ...signStage(journey, coin) },
    { key: PAYMENT_STAGES.HANDED_OVER, ...handoverStage(journey) },
    { key: PAYMENT_STAGES.MEMPOOLS, ...mempoolStage(journey, isRefused) },
    { key: PAYMENT_STAGES.PICKED, ...candidateStage(journey, isRefused, lostToTwin, candidateMinerIds) },
    { key: PAYMENT_STAGES.SEALED, ...minedStage(journey, coin, lostToTwin) },
    { key: PAYMENT_STAGES.PAID, ...balanceStage(journey, coin) },
    { key: PAYMENT_STAGES.CONFIRMED, ...confirmationsStage(journey) }
  ];
  if (isRefused || lostToTwin) {
    for (const stage of stages.slice(4)) {
      if (stage.state !== STAGE_STATES.FAILED) stage.state = STAGE_STATES.WAITING;
    }
  }
  return stages;
}
