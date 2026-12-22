import { WalletDirectory } from '../ledger/wallets.js';
import { SignatureVerifier } from '../ledger/transaction.js';
import { BlockStore } from '../ledger/blockStore.js';
import { createGenesisBlock } from '../ledger/blockFactory.js';
import { GENESIS_BALANCE, INITIAL_DIFFICULTY } from '../ledger/ledgerParameters.js';
import { encodeCompactTarget, targetFromDifficulty } from '../ledger/proofOfWorkTarget.js';
import { LedgerPeerDirectory } from './ledgerPeer.js';
import { PropagationTracker } from './propagationTracker.js';
import { TransactionRelay, BROADCAST_MODES } from './transactionRelay.js';
import { BlockRelay } from './blockRelay.js';
import { LightClientGateway } from './lightClientGateway.js';
import { WalletService } from './walletService.js';
import { TransactionGenerator } from './transactionGenerator.js';
import { MiningController } from './miningController.js';
import { buildLedgerSnapshot, describeBlockInDetail } from './ledgerSnapshot.js';
import { listOverlayNeighbours } from '../chord/overlayNeighbours.js';
import { AttackCoordinator } from './attackCoordinator.js';
import { describeMinedBlock } from './minedBlockEvent.js';
import { PaymentFollower } from './paymentFollower.js';

const SYNC_DELAY_SECONDS = 1;


// BLKacademica on top of the Chord ring: wallets, mempools, block relay and mining, plugged into the engine
class LedgerExtension {
  constructor(engine) {
    const settings = engine.settings.ledger || {};
    const peerNetwork = engine.peerNetwork;
    const scheduler = engine.scheduler;
    const random = engine.random;
    const terminalIds = peerNetwork.terminals.filter((terminal) => !terminal.isVirtual).map((terminal) => terminal.id);
    this.engine = engine;
    this.peerNetwork = peerNetwork;
    this.focusPeerId = null;
    this.reorgCount = 0;
    this.deepestReorg = 0;
    this.attack = null;
    this.wallets = new WalletDirectory(terminalIds, engine.settings.seed);
    this.verifier = new SignatureVerifier();
    const genesisBits = encodeCompactTarget(targetFromDifficulty(settings.initialDifficulty || INITIAL_DIFFICULTY));
    this.blockStore = new BlockStore({
      genesisBlock: createGenesisBlock(genesisBits),
      genesisState: BlockStore.createGenesisState(this.wallets.addresses(), GENESIS_BALANCE),
      signatureVerifier: this.verifier
    });
    this.tracker = new PropagationTracker();
    this.ledgerPeers = new LedgerPeerDirectory(this.blockStore, (peerId, tipChange) => this.handleTipChanged(peerId, tipChange));
    this.relay = new TransactionRelay({ peerNetwork, ledgerPeers: this.ledgerPeers, verifier: this.verifier, tracker: this.tracker, random, scheduler });
    this.blockRelay = new BlockRelay({ peerNetwork, ledgerPeers: this.ledgerPeers, blockStore: this.blockStore, tracker: this.tracker, scheduler, onBlockConnected: (peerId, entry) => this.handleBlockConnected(entry) });
    this.gateway = new LightClientGateway({ peerNetwork, relay: this.relay, tracker: this.tracker, onResponse: (response) => this.handleGatewayResponse(response) });
    this.walletService = new WalletService({ wallets: this.wallets, peerNetwork, ledgerPeers: this.ledgerPeers, relay: this.relay, gateway: this.gateway, tracker: this.tracker, scheduler });
    this.generator = new TransactionGenerator({
      scheduler, random, walletService: this.walletService, wallets: this.wallets, terminalIds, referenceState: () => this.referenceState(),
      isTerminalUp: (terminalId) => peerNetwork.isTerminalUp(terminalId),
      paymentTerminalIds: () => (this.walletService.lastSigned ? [this.walletService.lastSigned.terminalId, ...this.walletService.lastSigned.recipientIds] : []),
      reservedTerminalIds: settings.attack ? [settings.attack.attackerPeerId, settings.attack.accompliceTerminalId] : []
    });
    this.mining = new MiningController({
      peerNetwork, ledgerPeers: this.ledgerPeers, blockStore: this.blockStore, wallets: this.wallets, scheduler, random, tracker: this.tracker, blockRelay: this.blockRelay,
      onBlockMined: (peerId, block) => engine.recordEvent('block', describeMinedBlock(peerId, block))
    });
    this.paymentFollower = new PaymentFollower(this);
    this.onlinePeerIds = new Set();
    peerNetwork.onMembershipChange(() => this.handleMembershipChange());
    this.relay.setMode(settings.broadcastMode || BROADCAST_MODES.CHORD);
    this.mining.configure(settings.miners || []);
    if (settings.attack) {
      this.attack = new AttackCoordinator({ engine, ledger: this, settings: settings.attack });
      this.relay.isBlackHole = (peerId) => this.attack.isBlackHole(peerId);
      this.blockRelay.isBlackHole = (peerId) => this.attack.isBlackHole(peerId);
    }
    this.generator.configure(settings.transactionsPerMinute || 0);
  }

  // Narration: a block that every active peer now has, and transactions a gateway refused
  handleBlockConnected(entry) {
    const trace = this.tracker.blockTraceByHash.get(entry.block.hash);
    const onlinePeers = [...this.peerNetwork.onlinePeerIds].filter((peerId) => !this.attack?.isBlackHole(peerId));
    if (!trace || trace.hasReachedEveryone || !onlinePeers.every((peerId) => trace.arrivals.has(peerId))) return;
    trace.hasReachedEveryone = true;
    this.engine.recordEvent('block-everywhere', { peerId: trace.minerPeerId, hash: entry.block.hash, height: entry.height, peerCount: onlinePeers.length, milliseconds: (this.engine.now() - trace.foundAt) * 1000 });
  }

  handleGatewayResponse({ fromPeerId, toPeerId, txid, status, verdict }) {
    if (status >= 400) {
      this.engine.recordEvent('tx-refused', { peerId: fromPeerId, clientId: toPeerId, txid, status, verdict });
    }
  }

  referenceState() {
    const onlinePeerId = [...this.peerNetwork.onlinePeerIds][0];
    return onlinePeerId ? this.ledgerPeers.get(onlinePeerId).tipState() : this.blockStore.genesisEntry.state;
  }

  handleTipChanged(peerId, tipChange) {
    this.mining.onTipChanged(peerId);
    this.attack?.onTipChanged(peerId);
    if (tipChange.disconnected.length > 0) {
      this.reorgCount += 1;
      this.deepestReorg = Math.max(this.deepestReorg, tipChange.disconnected.length);
      this.engine.recordEvent('reorg', { peerId, depth: tipChange.disconnected.length });
    }
  }

  // A peer that stops loses its mempool; a peer that (re)joins catches up: in the handshake a neighbour sees a
  // lower height and announces its tip, and the newcomer pulls the missing blocks one parent at a time
  handleMembershipChange() {
    const currentOnline = new Set(this.peerNetwork.onlinePeerIds);
    for (const peerId of this.onlinePeerIds) {
      if (!currentOnline.has(peerId)) this.ledgerPeers.get(peerId).mempool.clear();
    }
    for (const peerId of currentOnline) {
      if (!this.onlinePeerIds.has(peerId)) this.scheduleSync(peerId);
    }
    this.onlinePeerIds = currentOnline;
    this.mining.onMembershipChange();
    this.attack?.onMembershipChange();
  }

  scheduleSync(peerId) {
    this.engine.scheduler.schedule(SYNC_DELAY_SECONDS, () => {
      const node = this.peerNetwork.chordNodes.get(peerId);
      if (!node || !this.peerNetwork.isOnline(peerId)) return;
      const ownHeight = this.ledgerPeers.get(peerId).tipEntry().height;
      const helper = listOverlayNeighbours(node).find((reference) => this.peerNetwork.isOnline(reference.peerId) && this.ledgerPeers.get(reference.peerId).tipEntry().height > ownHeight);
      if (helper) {
        this.blockRelay.sendInventory(helper.peerId, peerId, this.ledgerPeers.get(helper.peerId).tipEntry());
      }
    });
  }

  beforeEvent(fromTime, toTime) {
    this.mining.hashBetween(fromTime, toTime);
  }

  handleCommand(command) {
    if (this.attack?.handleCommand(command)) return;
    switch (command.action) {
      case 'focus':
        this.focusPeerId = command.peerId;
        break;
      case 'send-transaction': {
        const transaction = this.walletService.send({ ...command.transaction, kind: 'user' });
        if (transaction) this.engine.recordEvent(command.transaction.tamper ? 'tampered' : 'transaction', { peerId: command.transaction.fromTerminalId, txid: transaction.txid });
        break;
      }
      case 'double-spend': {
        const twins = this.walletService.doubleSpend(command.transaction);
        if (twins) this.engine.recordEvent('double-spend', { peerId: command.transaction.fromTerminalId, txid: twins[0].txid });
        break;
      }
      case 'set-broadcast-mode':
        this.relay.setMode(command.mode);
        break;
      case 'set-transaction-rate':
        this.generator.configure(command.transactionsPerMinute);
        break;
      case 'set-hashrate':
        this.mining.setHashrate(command.peerId, command.hashrate);
        break;
      default:
        break;
    }
  }

  inspect(kind, identifier) {
    return kind === 'block' ? describeBlockInDetail(this, identifier) : undefined;
  }

  extendSnapshot(snapshot) {
    snapshot.ledger = buildLedgerSnapshot(this);
  }
}

export function createLedgerExtension(engine) {
  return new LedgerExtension(engine);
}
