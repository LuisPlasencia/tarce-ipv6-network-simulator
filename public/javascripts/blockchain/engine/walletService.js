import { createSignedTransaction, tamperTransaction, buildSigningMessage } from '../ledger/transaction.js';

const TAMPER_EXTRA_AMOUNT = 100;
const IN_FLIGHT_SECONDS = 2;

// BLKacademica wallets of the terminals: choose the nonce, sign and hand the transaction to the network,
// directly if the terminal runs a peer, or through a gateway peer if it is a light client
export class WalletService {
  constructor({ wallets, peerNetwork, ledgerPeers, relay, gateway, tracker, scheduler }) {
    this.wallets = wallets;
    this.peerNetwork = peerNetwork;
    this.ledgerPeers = ledgerPeers;
    this.relay = relay;
    this.gateway = gateway;
    this.tracker = tracker;
    this.scheduler = scheduler;
    this.lastNonceByTerminal = new Map();
    this.lastSigned = null;
  }

  runsJoinedPeer(terminalId) {
    return this.peerNetwork.isOnline(terminalId) && this.peerNetwork.chordNodes.get(terminalId)?.isJoined;
  }

  // Like a wallet asking its node: confirmed nonce plus own transactions waiting in that node's mempool.
  // Transactions still travelling to the gateway are not there yet, so a nonce used moments ago is also skipped
  nextNonce(terminalId, referencePeerId) {
    const address = this.wallets.walletOf(terminalId).address;
    const referencePeer = this.ledgerPeers.get(referencePeerId);
    const confirmedNonce = referencePeer.tipState().get(address).nonce;
    const pendingNonce = confirmedNonce + referencePeer.mempool.pendingCount(address, confirmedNonce);
    const lastUsed = this.lastNonceByTerminal.get(terminalId);
    const isInFlight = lastUsed && this.scheduler.now() - lastUsed.time < IN_FLIGHT_SECONDS;
    return isInFlight ? Math.max(pendingNonce, lastUsed.nonce + 1) : pendingNonce;
  }

  sign(terminalId, { toTerminalId, amount, fee, nonce }, { remember = true } = {}) {
    const wallet = this.wallets.walletOf(terminalId);
    const transaction = createSignedTransaction(wallet, { to: this.wallets.walletOf(toTerminalId).address, amount, fee, nonce });
    if (remember) {
      this.lastNonceByTerminal.set(terminalId, { nonce, time: this.scheduler.now() });
    }
    return transaction;
  }

  rememberSignature(terminalId, transaction, details) {
    this.lastSigned = {
      terminalId,
      address: transaction.from,
      publicKey: transaction.publicKey,
      signingMessage: buildSigningMessage(transaction),
      signingHash: transaction.signingHash,
      signature: transaction.signature,
      txid: transaction.txid,
      nonce: transaction.nonce,
      time: this.scheduler.now(),
      ...details
    };
  }

  send({ fromTerminalId, toTerminalId, amount, fee, tamper = false, kind = 'user' }) {
    if (!this.peerNetwork.isTerminalUp(fromTerminalId)) return null;
    const gateways = this.gateway.rankGateways(fromTerminalId);
    const isOwnPeer = this.runsJoinedPeer(fromTerminalId) && !tamper;
    const gatewayPeerId = isOwnPeer ? null : gateways[0]?.peerId;
    if (!isOwnPeer && !gatewayPeerId) return null;
    const nonce = this.nextNonce(fromTerminalId, isOwnPeer ? fromTerminalId : gatewayPeerId);
    const signed = this.sign(fromTerminalId, { toTerminalId, amount, fee, nonce }, { remember: !tamper });
    const transaction = tamper ? tamperTransaction(signed, TAMPER_EXTRA_AMOUNT) : signed;
    const startedAt = this.scheduler.now();
    this.tracker.startTransaction(transaction, { originPeerId: isOwnPeer ? fromTerminalId : gatewayPeerId, clientTerminalId: isOwnPeer ? null : fromTerminalId, startedAt, kind: tamper ? 'tampered' : kind });
    if (kind === 'user') {
      this.rememberSignature(fromTerminalId, signed, { path: isOwnPeer ? 'peer' : 'light-client', gatewayPeerIds: gatewayPeerId ? [gatewayPeerId] : [], tampered: tamper, sentAmount: transaction.amount, recipientIds: [toTerminalId] });
    }
    if (isOwnPeer) {
      this.relay.originate(fromTerminalId, transaction);
    } else {
      this.gateway.submit(fromTerminalId, gatewayPeerId, transaction);
    }
    return transaction;
  }

  // Two transactions with the same nonce to different recipients, handed at the same time to two peers far from each
  // other but at a similar distance from the sender, so that each one reaches part of the network first
  doubleSpend({ fromTerminalId, firstRecipientId, secondRecipientId, amount, fee }) {
    if (!this.peerNetwork.isTerminalUp(fromTerminalId)) return null;
    const gateways = this.gateway.rankGateways(fromTerminalId);
    if (gateways.length < 2) return null;
    const transport = this.peerNetwork.transport;
    let bestPair = null;
    for (const first of gateways) {
      for (const second of gateways) {
        if (first.peerId >= second.peerId) continue;
        const score = transport.roundTripSeconds(first.peerId, second.peerId) / 2 - 1.5 * Math.abs(first.roundTripSeconds - second.roundTripSeconds);
        if (!bestPair || score > bestPair.score) bestPair = { score, first: first.peerId, second: second.peerId };
      }
    }
    const nearGateway = bestPair.first;
    const farGateway = bestPair.second;
    const nonce = this.nextNonce(fromTerminalId, nearGateway);
    const first = this.sign(fromTerminalId, { toTerminalId: firstRecipientId, amount, fee, nonce });
    const second = this.sign(fromTerminalId, { toTerminalId: secondRecipientId, amount, fee, nonce });
    const startedAt = this.scheduler.now();
    this.tracker.startTransaction(first, { originPeerId: nearGateway, clientTerminalId: fromTerminalId, startedAt, kind: 'double-spend' });
    this.tracker.startTransaction(second, { originPeerId: farGateway, clientTerminalId: fromTerminalId, startedAt, kind: 'double-spend' });
    this.rememberSignature(fromTerminalId, first, { path: 'double-spend', gatewayPeerIds: [nearGateway, farGateway], tampered: false, sentAmount: amount, twinTxid: second.txid, recipientIds: [firstRecipientId, secondRecipientId] });
    this.gateway.submit(fromTerminalId, nearGateway, first);
    this.gateway.submit(fromTerminalId, farGateway, second);
    return [first, second];
  }
}
