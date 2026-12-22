import { tr } from '../../i18n/language.js';

export const BLOCKCHAIN_GUIDE_CHAPTER = 12;

// Tooltip of the graph nodes of the blockchain page; peer information comes from the latest snapshot
function describeRole(roleInfo) {
  if (!roleInfo) return null;
  switch (roleInfo.role) {
    case 'miner': return tr('Minero: además de validar, prueba nonces para sellar el próximo bloque y cobrar la recompensa y las comisiones.', 'Miner: besides validating, it tries nonces to seal the next block and collect the reward and the fees.');
    case 'full-node': return tr('Nodo completo: comprueba cada transacción y cada bloque, guarda la cadena entera y la reenvía. No cobra nada: la red es fiable porque muchos lo hacen.', 'Full node: checks every transaction and block, keeps the whole chain and passes it on. It earns nothing: the network is trustworthy because many do it.');
    case 'crashed': return null;
    default: return tr('Cliente ligero: solo tiene una cartera; entrega sus pagos a un peer por HTTP/3 y confía en él para saber su saldo.', 'Light client: it only has a wallet; it hands its payments to a peer over HTTP/3 and trusts it to learn its balance.');
  }
}

export function describeBlockchainNode(node, peer, roleInfo) {
  if (node.type === 'router') {
    return {
      title: `Router ${node.label}`,
      fullName: node.loopback || '',
      explanation: tr('Router IPv6: reenvía los paquetes por la ruta de menor latencia. No sabe nada de Chord ni de la blockchain: para él son datagramas UDP de QUIC.', 'IPv6 router: forwards packets along the lowest-latency route. It knows nothing about Chord or the blockchain: to it they are QUIC UDP datagrams.'),
      chapter: 1
    };
  }
  const status = peer?.isOnline
    ? tr(`Peer activo con ID ${peer.chordId} en el anillo.`, `Active peer with ID ${peer.chordId} on the ring.`)
    : peer?.isCrashed
      ? tr('Ha fallado: está apagado y no hace nada. Su saldo sigue en la cadena, porque el dinero no se guarda en el equipo.', 'It has failed: it is switched off and does nothing. Its balance is still on the chain, because the money is not stored in the terminal.')
      : tr('Encendido, pero no ejecuta RedP2PAcademica (no está en el anillo).', 'On, but not running RedP2PAcademica (it is not on the ring).');
  return {
    title: tr(`Equipo terminal ${node.label}`, `End terminal ${node.label}`),
    fullName: `${node.address} · ${node.prefix}`,
    explanation: tr('Equipo de usuario que puede ejecutar RedP2PAcademica (peer de Chord) y BLKacademica (cartera y minero).', 'User equipment that can run RedP2PAcademica (Chord peer) and BLKacademica (wallet and miner).'),
    details: [status, describeRole(roleInfo), roleInfo?.isBehind ? tr(`Va por el bloque #${roleInfo.tipHeight}: aún no le ha llegado el último.`, `It is at block #${roleInfo.tipHeight}: the latest one has not reached it yet.`) : null].filter(Boolean),
    chapter: BLOCKCHAIN_GUIDE_CHAPTER
  };
}
