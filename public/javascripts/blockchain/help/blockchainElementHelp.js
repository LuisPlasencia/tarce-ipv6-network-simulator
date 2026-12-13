import { tr } from '../../i18n/language.js';

export const BLOCKCHAIN_GUIDE_CHAPTER = 12;

// Tooltip of the graph nodes of the blockchain page; peer information comes from the latest snapshot
export function describeBlockchainNode(node, peer) {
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
    : tr('Ahora no ejecuta RedP2PAcademica (no está en el anillo).', 'It is not running RedP2PAcademica now (it is not on the ring).');
  return {
    title: tr(`Equipo terminal ${node.label}`, `End terminal ${node.label}`),
    fullName: `${node.address} · ${node.prefix}`,
    explanation: tr('Equipo de usuario que puede ejecutar RedP2PAcademica (peer de Chord) y BLKacademica (cartera y minero).', 'User equipment that can run RedP2PAcademica (Chord peer) and BLKacademica (wallet and miner).'),
    details: [status],
    chapter: BLOCKCHAIN_GUIDE_CHAPTER
  };
}
