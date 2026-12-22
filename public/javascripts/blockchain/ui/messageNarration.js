import { tr } from '../../i18n/language.js';
import { formatInteger, formatNumber } from './blockchainFormat.js';
import { LOSS_CAUSES } from '../network/messageCatalog.js';

const REFUSAL_REASONS = {
  'invalid-signature': tr('la firma no corresponde a los datos', 'the signature does not match the data'),
  'double-spend-conflict': tr('ya tiene otra transacción con el mismo nonce (doble gasto)', 'it already has another transaction with the same nonce (double spend)'),
  'nonce-already-used': tr('ese nonce ya está usado', 'that nonce is already used'),
  'insufficient-funds': tr('el saldo no alcanza', 'the balance is not enough')
};

const fieldOf = (entry, name) => entry.payload?.fields?.[name] ?? entry.payload?.[name];

// A message to someone who is no longer there: the sender has not found out yet
function describeLostMessage({ fromPeerId, toPeerId, lossCause }) {
  return lossCause === LOSS_CAUSES.CRASHED
    ? tr(`${fromPeerId} aún cree que ${toPeerId} sigue en el anillo y le escribe, pero está apagado: su router descarta el paquete y nadie contesta.`, `${fromPeerId} still thinks ${toPeerId} is on the ring and writes to it, but it is switched off: its router drops the packet and nobody answers.`)
    : tr(`${fromPeerId} aún cree que ${toPeerId} sigue en el anillo y le escribe. El equipo está encendido, pero ya no ejecuta RedP2PAcademica: ignora el mensaje.`, `${fromPeerId} still thinks ${toPeerId} is on the ring and writes to it. The terminal is on but no longer runs RedP2PAcademica: it ignores the message.`);
}

// One sentence per message type: what is being sent and why
export function describeMessage(entry) {
  if (entry.lossCause) return describeLostMessage(entry);
  const from = entry.fromPeerId;
  const to = entry.toPeerId;
  const payload = entry.payload || {};
  switch (entry.type) {
    case 'FIND_SUCCESSOR':
      return payload.purpose === 'join'
        ? tr(`${from} pide a ${to} su sucesor para entrar en el anillo (posición #${payload.key}).`, `${from} asks ${to} for its successor to enter the ring (position #${payload.key}).`)
        : tr(`${from} reenvía la búsqueda de la clave #${payload.key} a ${to}: es el finger que más se acerca a la clave sin pasarla (salto ${(payload.hopCount ?? 0) + 1}).`, `${from} forwards the lookup of key #${payload.key} to ${to}: it is the finger that gets closest to the key without passing it (hop ${(payload.hopCount ?? 0) + 1}).`);
    case 'SUCCESSOR_FOUND':
      return tr(`${from} es el responsable de la clave #${payload.key} y se lo dice directamente a ${to}, que empezó la búsqueda.`, `${from} is responsible for key #${payload.key} and tells ${to}, which started the lookup, directly.`);
    case 'GET_PREDECESSOR':
      return tr(`stabilize: ${from} pregunta a su sucesor ${to} quién es su predecesor, por si ha entrado alguien entre ellos.`, `stabilize: ${from} asks its successor ${to} who its predecessor is, in case someone joined between them.`);
    case 'PREDECESSOR_REPLY':
      return tr(`${from} contesta a ${to} con su predecesor y su lista de sucesores.`, `${from} answers ${to} with its predecessor and its successor list.`);
    case 'NOTIFY':
      return tr(`notify: ${from} se presenta a ${to} como posible predecesor.`, `notify: ${from} introduces itself to ${to} as a possible predecessor.`);
    case 'PING':
      return tr(`check_predecessor: ${from} comprueba que su predecesor ${to} sigue vivo.`, `check_predecessor: ${from} checks that its predecessor ${to} is still alive.`);
    case 'PONG':
      return tr(`${from} responde: sigue en el anillo.`, `${from} answers: it is still on the ring.`);
    case 'LEAVE':
      return tr(`${from} se va ordenadamente y avisa a ${to} para que reparen el anillo sin esperar a un fallo.`, `${from} leaves gracefully and tells ${to} so the ring is repaired without waiting for a failure.`);
    case 'QUIC_INITIAL':
      return tr(`${from} abre una conexión QUIC con ${to} antes de su primer mensaje (Initial, con TLS 1.3).`, `${from} opens a QUIC connection to ${to} before its first message (Initial, with TLS 1.3).`);
    case 'QUIC_HANDSHAKE':
      return tr(`${from} completa el handshake QUIC con ${to}: tras 1 RTT ya pueden enviarse datos cifrados.`, `${from} completes the QUIC handshake with ${to}: after 1 RTT encrypted data can flow.`);
    case 'TX': {
      const limit = fieldOf(entry, 'limit');
      return limit
        ? tr(`${from} pasa la transacción ${fieldOf(entry, 'txid')} a ${to} y le encarga el tramo del anillo hasta ${limit} (difusión El-Ansary).`, `${from} passes transaction ${fieldOf(entry, 'txid')} to ${to} and hands it the stretch of the ring up to ${limit} (El-Ansary broadcast).`)
        : tr(`${from} reenvía la transacción ${fieldOf(entry, 'txid')} a ${to}, uno de sus vecinos elegidos al azar (gossip).`, `${from} forwards transaction ${fieldOf(entry, 'txid')} to ${to}, one of its randomly chosen neighbours (gossip).`);
    }
    case 'INV':
      return tr(`${from} anuncia a ${to} que tiene el bloque #${fieldOf(entry, 'height')}: solo envía el hash (INV).`, `${from} tells ${to} it has block #${fieldOf(entry, 'height')}: it only sends the hash (INV).`);
    case 'GETDATA':
      return tr(`${from} no tiene ese bloque y se lo pide a ${to} (GETDATA).`, `${from} does not have that block and asks ${to} for it (GETDATA).`);
    case 'BLOCK':
      return tr(`${from} envía el bloque #${fieldOf(entry, 'height')} completo a ${to}, que lo comprobará con un solo hash antes de reenviarlo.`, `${from} sends the full block #${fieldOf(entry, 'height')} to ${to}, which will check it with a single hash before passing it on.`);
    case 'HTTP_POST_TX':
      return tr(`${from} no es peer: entrega su transacción a ${to} con un POST /tx por HTTP/3 (cliente ligero).`, `${from} is not a peer: it hands its transaction to ${to} with a POST /tx over HTTP/3 (light client).`);
    case 'HTTP_RESPONSE':
      return tr(`${from} responde a ${to} con HTTP ${fieldOf(entry, 'status')}.`, `${from} answers ${to} with HTTP ${fieldOf(entry, 'status')}.`);
    default:
      return `${entry.type}: ${from} → ${to}`;
  }
}

// One sentence per simulation event, with the reason behind it when it helps
export function describeEvent(event) {
  const peer = event.peerId;
  switch (event.kind) {
    case 'join': return tr(`${peer} arranca RedP2PAcademica y busca su sitio en el anillo.`, `${peer} starts RedP2PAcademica and looks for its place on the ring.`);
    case 'leave': return tr(`${peer} sale del anillo por las buenas: avisa a sus vecinos con LEAVE para que lo reparen ya. El equipo sigue encendido.`, `${peer} leaves the ring politely: it tells its neighbours with LEAVE so that they repair it at once. The terminal stays on.`);
    case 'fail': return tr(`${peer} se apaga de golpe: no avisa a nadie, no envía nada más, y sus vecinos aún creen que está ahí.`, `${peer} goes down suddenly: it warns nobody, sends nothing more, and its neighbours still think it is there.`);
    case 'silence': return tr(`${peer} se cansa de esperar a ${event.lostPeerId} (${formatNumber(event.seconds, 1)} s después de irse) y lo borra de sus tablas.`, `${peer} gives up waiting for ${event.lostPeerId} (${formatNumber(event.seconds, 1)} s after it went) and deletes it from its tables.`);
    case 'forgotten': return event.isFailure
      ? tr(`Nadie en el anillo recuerda ya a ${peer}: descubrir el fallo por su cuenta les ha costado ${formatNumber(event.seconds, 1)} s.`, `Nobody on the ring remembers ${peer} any more: finding out about the failure by themselves took them ${formatNumber(event.seconds, 1)} s.`)
      : tr(`Nadie en el anillo recuerda ya a ${peer}, ${formatNumber(event.seconds, 1)} s después de despedirse.`, `Nobody on the ring remembers ${peer} any more, ${formatNumber(event.seconds, 1)} s after it said goodbye.`);
    case 'lookup': return tr(`${peer} empieza a buscar la clave «${event.keyLabel}» (#${event.key}).`, `${peer} starts looking up key “${event.keyLabel}” (#${event.key}).`);
    case 'lookup-done': return event.isCorrect
      ? tr(`La búsqueda de «${event.keyLabel}» termina en ${event.ownerPeerId} tras ${event.hopCount} saltos del overlay: es el dueño correcto.`, `The lookup of “${event.keyLabel}” ends at ${event.ownerPeerId} after ${event.hopCount} overlay hops: the right owner.`)
      : tr(`La búsqueda de «${event.keyLabel}» termina en ${event.ownerPeerId}, pero no es el dueño correcto: el anillo aún no se ha estabilizado.`, `The lookup of “${event.keyLabel}” ends at ${event.ownerPeerId}, but it is not the right owner: the ring has not stabilized yet.`);
    case 'transaction': return tr(`La cartera de ${peer} firma un pago y lo envía a la red.`, `${peer}'s wallet signs a payment and sends it to the network.`);
    case 'tampered': return tr(`La cartera de ${peer} firma un pago, pero la cantidad se cambia por el camino.`, `${peer}'s wallet signs a payment, but the amount is changed on the way.`);
    case 'double-spend': return tr(`${peer} firma dos pagos con el mismo nonce y los entrega a la vez a dos peers alejados: un doble gasto.`, `${peer} signs two payments with the same nonce and hands them at once to two distant peers: a double spend.`);
    case 'tx-refused': return tr(`${peer} rechaza la transacción de ${event.clientId} con HTTP ${event.status}: ${REFUSAL_REASONS[event.verdict] || event.verdict}.`, `${peer} refuses ${event.clientId}'s transaction with HTTP ${event.status}: ${REFUSAL_REASONS[event.verdict] || event.verdict}.`);
    case 'block': return tr(
      `${peer} encuentra el bloque #${event.height} tras ${formatInteger(event.attempts)} intentos, con ${event.transactionCount} ${event.transactionCount === 1 ? 'transacción' : 'transacciones'}: cobra ${formatInteger((event.reward ?? 0) + event.fees)} TRC (${event.reward ?? 0} nuevos + ${event.fees} de comisiones) y lo anuncia con INV.`,
      `${peer} finds block #${event.height} after ${formatInteger(event.attempts)} attempts, with ${event.transactionCount} ${event.transactionCount === 1 ? 'transaction' : 'transactions'}: it earns ${formatInteger((event.reward ?? 0) + event.fees)} TRC (${event.reward ?? 0} new + ${event.fees} in fees) and announces it with INV.`);
    case 'block-everywhere': return tr(`El bloque #${event.height} ya está en los ${event.peerCount} peers: tardó ${formatNumber(event.milliseconds, 0)} ms en llegar a todos.`, `Block #${event.height} is now on all ${event.peerCount} peers: it took ${formatNumber(event.milliseconds, 0)} ms to reach everyone.`);
    case 'reorg': return tr(`${peer} cambia a una rama con más trabajo: ${event.depth} bloque(s) salen de su cadena y sus transacciones vuelven a la mempool.`, `${peer} switches to a branch with more work: ${event.depth} block(s) leave its chain and their transactions go back to the mempool.`);
    case 'attack-started': return tr(`${peer} paga en público al comerciante y empieza a minar en secreto una rama donde ese dinero vuelve a su cómplice.`, `${peer} pays the merchant in public and starts secretly mining a branch where that money goes to its accomplice.`);
    case 'attack-success': return tr(`¡Doble gasto con éxito! ${peer} publica su rama secreta, más larga, y el pago al comerciante desaparece.`, `Double spend succeeded! ${peer} publishes its longer secret branch and the payment to the merchant disappears.`);
    case 'attack-failed': return tr(`El doble gasto de ${peer} fracasa: la cadena honesta se le escapa.`, `${peer}'s double spend fails: the honest chain gets away.`);
    case 'eclipse': return tr(`Eclipse: el atacante coloca identidades Sybil alrededor de ${peer}.`, `Eclipse: the attacker places Sybil identities around ${peer}.`);
    default: return `${event.kind} · ${peer || ''}`;
  }
}
