import { describeTransactionFields } from './transactionRelay.js';

const HTTP_STATUS_BY_VERDICT = {
  accepted: 202,
  duplicate: 200,
  'invalid-signature': 400,
  'double-spend-conflict': 409
};
const DEFAULT_REFUSAL_STATUS = 422;

// Terminals that do not run a peer hand their transactions to a nearby peer with an HTTP/3 POST /tx
export class LightClientGateway {
  constructor({ peerNetwork, relay, tracker, onResponse = () => {} }) {
    this.peerNetwork = peerNetwork;
    this.onResponse = onResponse;
    this.relay = relay;
    this.tracker = tracker;
    peerNetwork.registerHandler('HTTP_POST_TX', (delivery) => this.handlePost(delivery));
    peerNetwork.registerHandler('HTTP_RESPONSE', (delivery) => this.handleResponse(delivery));
  }

  // Joined peers ordered by round-trip time from the terminal
  rankGateways(terminalId) {
    return this.peerNetwork.joinedNodes()
      .filter((node) => node.peerId !== terminalId)
      .map((node) => ({ peerId: node.peerId, roundTripSeconds: this.peerNetwork.transport.roundTripSeconds(terminalId, node.peerId) }))
      .sort((first, second) => first.roundTripSeconds - second.roundTripSeconds);
  }

  submit(clientTerminalId, gatewayPeerId, transaction) {
    this.peerNetwork.send(clientTerminalId, gatewayPeerId, 'HTTP_POST_TX', { transaction }, {
      summary: { fields: describeTransactionFields(transaction) }
    });
  }

  handlePost({ fromPeerId, toPeerId, payload }) {
    const verdict = this.relay.originate(toPeerId, payload.transaction);
    const status = HTTP_STATUS_BY_VERDICT[verdict] ?? DEFAULT_REFUSAL_STATUS;
    this.peerNetwork.send(toPeerId, fromPeerId, 'HTTP_RESPONSE', { txid: payload.transaction.txid, status, verdict }, {
      summary: { status, fields: { status, verdict, txid: payload.transaction.txid.slice(0, 16) } }
    });
  }

  handleResponse({ fromPeerId, toPeerId, payload }) {
    this.tracker.recordHttpStatus(payload.txid, payload.status);
    this.onResponse({ fromPeerId, toPeerId, txid: payload.txid, status: payload.status, verdict: payload.verdict });
  }
}
