import { RING_BITS, RING_SIZE, P2P_PORT } from '../chord/chordIdentifiers.js';
import { buildIdealRing, computeIdealState } from '../chord/ringInspector.js';
import { tr } from '../../i18n/language.js';
import { createElement, createTable } from './domHelpers.js';
import { describePeerReference } from './blockchainFormat.js';

// Everything one peer knows: how its ID was computed, its neighbours and its finger table checked against the ideal ring
export class PeerDetailPanel {
  constructor(containerElement) {
    this.containerElement = containerElement;
  }

  render(snapshot, selectedPeerId, { idFromPrefixOnly = false } = {}) {
    const peer = snapshot.peers.find((candidate) => candidate.peerId === selectedPeerId);
    if (!peer || !peer.state) {
      this.containerElement.replaceChildren(createElement('p', 'panel-hint', tr('Pulsa un peer activo en el anillo o en el grafo.', 'Tap an active peer on the ring or in the graph.')));
      return;
    }
    const joinedPeers = snapshot.peers.filter((candidate) => candidate.state?.isJoined).map((candidate) => ({ peerId: candidate.peerId, chordId: candidate.chordId }));
    const ideal = joinedPeers.some((candidate) => candidate.peerId === peer.peerId)
      ? computeIdealState(peer, buildIdealRing(joinedPeers), 3)
      : null;
    const formula = idFromPrefixOnly
      ? `ID = SHA-256("${peer.prefix}") mod 2^${RING_BITS} = ${peer.chordId}`
      : `ID = SHA-256("${peer.address}|${P2P_PORT}") mod 2^${RING_BITS} = ${peer.chordId}`;
    const identity = createElement('div', 'peer-identity');
    identity.append(
      createElement('h3', 'peer-identity-title', `${peer.peerId} · ID ${peer.chordId}`),
      createElement('p', 'peer-identity-line', `${tr('Dirección', 'Address')}: ${peer.address} · ${tr('puerto', 'port')} ${P2P_PORT}`),
      createElement('code', 'peer-formula', formula),
      createElement('p', 'peer-identity-line', `${tr('Predecesor', 'Predecessor')}: ${describePeerReference(peer.state.predecessor)}`),
      createElement('p', 'peer-identity-line', `${tr('Lista de sucesores', 'Successor list')}: ${peer.state.successorList.map(describePeerReference).join(' → ')}`)
    );
    if (!peer.state.isJoined) {
      identity.appendChild(createElement('p', 'panel-hint', tr('Uniéndose: espera la respuesta de su búsqueda de sucesor.', 'Joining: waiting for the answer to its successor lookup.')));
    }
    const rows = peer.state.fingers.map((finger, index) => {
      const end = (finger.start + 2 ** index) % RING_SIZE;
      const isCorrect = ideal && finger.node && finger.node.peerId === ideal.fingerNodes[index].peerId;
      const status = createElement('span', isCorrect ? 'finger-ok' : 'finger-stale', isCorrect ? '✓' : (finger.node ? tr('desactualizado', 'stale') : tr('vacío', 'empty')));
      return [String(index + 1), `${peer.chordId} + 2^${index} = ${finger.start}`, `[${finger.start}, ${end})`, describePeerReference(finger.node), status];
    });
    const table = createTable([tr('i', 'i'), tr('Inicio', 'Start'), tr('Intervalo', 'Interval'), tr('Finger (sucesor del inicio)', 'Finger (successor of start)'), tr('¿Correcto?', 'Correct?')], rows);
    const tableWrapper = createElement('div', 'table-scroll');
    tableWrapper.appendChild(table);
    this.containerElement.replaceChildren(identity, createElement('h3', 'panel-heading', tr('Tabla de fingers', 'Finger table')), tableWrapper);
  }
}
