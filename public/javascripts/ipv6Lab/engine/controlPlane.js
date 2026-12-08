import { CONTROL_PROTOCOLS } from '../catalog/protocolCatalog.js';
import { getSlicePlanView } from '../catalog/slicePlan.js';
import { tr } from '../../i18n/language.js';

const RECENT_MESSAGE_LIMIT = 40;
const BYTE_HISTORY_SECONDS = 10;
const IPV6_HEADER_BYTES = 40;
// Transport overhead per protocol on top of IPv6: TCP 20, SCTP common header 12 + DATA chunk 16, UDP 8, TLS record 29
const TRANSPORT_OVERHEAD_BYTES = { TCP: 20, SCTP: 28, UDP: 8 };
const TLS_OVERHEAD_BYTES = 29;
const TLS_PROTOCOLS = new Set(['openflow', 'kubernetes']);
const STAGGER_SECONDS = 0.15;

function wireBytes(protocolId, payloadBytes) {
  const protocol = CONTROL_PROTOCOLS[protocolId];
  return IPV6_HEADER_BYTES + TRANSPORT_OVERHEAD_BYTES[protocol.layer4] + (TLS_PROTOCOLS.has(protocolId) ? TLS_OVERHEAD_BYTES : 0) + payloadBytes;
}

// Generates and records control-plane messages (SDN, 5GC signalling, orchestration, telemetry) and their animations
export class ControlPlane {
  constructor({ networkModel, scheduler, getNow }) {
    this.networkModel = networkModel;
    this.scheduler = scheduler;
    this.getNow = getNow;
    this.recentMessages = [];
    this.statsByProtocol = Object.fromEntries(Object.keys(CONTROL_PROTOCOLS).map((protocolId) => [protocolId, { messages: 0, bytes: 0 }]));
    this.bytesBySecond = new Map();
    this.pendingTransmissions = [];
    this.nextMessageId = 1;
    this.isEnabled = true;
  }

  // Levels without SDN have no control channel: their routers are configured by hand and nothing is sent
  setEnabled(isEnabled) {
    this.isEnabled = isEnabled;
  }

  // nodeId is the router or 5G access at the far end of the cloud channel; direction 'down' goes from the cloud to it
  send({ protocolId, fromRole, toRole, nodeId, direction, message, detail, payloadBytes }) {
    if (!this.isEnabled) {
      return null;
    }
    const node = nodeId ? this.networkModel.getNode(nodeId) : null;
    const record = {
      id: this.nextMessageId++,
      time: this.getNow(),
      protocolId,
      fromRole,
      toRole,
      nodeId,
      nodeLabel: node ? node.label : tr('Nube', 'Cloud'),
      message,
      detail,
      bytes: wireBytes(protocolId, payloadBytes)
    };
    this.recentMessages.push(record);
    if (this.recentMessages.length > RECENT_MESSAGE_LIMIT) {
      this.recentMessages.shift();
    }
    this.statsByProtocol[protocolId].messages += 1;
    this.statsByProtocol[protocolId].bytes += record.bytes;
    this.addBytes('control', record.bytes);

    const cloudNode = this.networkModel.cloudNode;
    if (cloudNode && node && node.id !== cloudNode.id) {
      const nodePath = direction === 'down' ? [cloudNode.id, node.id] : [node.id, cloudNode.id];
      this.pendingTransmissions.push({
        kind: 'control',
        protocolId,
        message,
        detail,
        bytes: record.bytes,
        fromRole,
        toRole,
        nodeLabel: record.nodeLabel,
        nodePath,
        hopDelaysMs: [this.networkModel.getControlChannelLatencyMs()],
        dropped: false
      });
    }
    return record;
  }

  sendLater(delaySeconds, message) {
    this.scheduler.after(delaySeconds, () => this.send(message));
  }

  addBytes(plane, bytes) {
    const second = Math.floor(this.getNow());
    if (!this.bytesBySecond.has(second)) {
      this.bytesBySecond.set(second, { control: 0, user: 0 });
    }
    this.bytesBySecond.get(second)[plane] += bytes;
    for (const storedSecond of this.bytesBySecond.keys()) {
      if (storedSecond < second - BYTE_HISTORY_SECONDS) {
        this.bytesBySecond.delete(storedSecond);
      }
    }
  }

  recordUserBytes(bytes) {
    this.addBytes('user', bytes);
  }

  bootstrap(settings) {
    const slices = getSlicePlanView(settings.slicePlan).slices;
    let delaySeconds = 0.2;
    for (const router of this.networkModel.routers) {
      const base = { protocolId: 'openflow', nodeId: router.id, payloadBytes: 8 };
      this.sendLater(delaySeconds, { ...base, fromRole: 'router', toRole: 'controller', direction: 'up', message: 'HELLO', detail: tr('Versión OpenFlow 1.3', 'OpenFlow version 1.3') });
      this.sendLater(delaySeconds + 0.05, { ...base, fromRole: 'controller', toRole: 'router', direction: 'down', message: 'FEATURES_REQUEST', detail: '' });
      this.sendLater(delaySeconds + 0.1, {
        ...base,
        fromRole: 'router',
        toRole: 'controller',
        direction: 'up',
        message: 'FEATURES_REPLY',
        detail: tr(`datapath ${router.loopback} · colas por puerto: 4`, `datapath ${router.loopback} · queues per port: 4`),
        payloadBytes: 32
      });
      delaySeconds += STAGGER_SECONDS;
    }
    for (const access of this.networkModel.accessNetworks.filter((node) => node.accessTechnology === '5g')) {
      const base = { protocolId: 'ngap', nodeId: access.id, payloadBytes: 120 };
      this.sendLater(delaySeconds, { protocolId: 'sctp', nodeId: access.id, fromRole: 'gnb', toRole: 'core5g', direction: 'up', message: 'INIT', detail: tr('Asociación SCTP multihomed (2 direcciones IPv6)', 'Multihomed SCTP association (2 IPv6 addresses)'), payloadBytes: 20 });
      this.sendLater(delaySeconds + 0.05, { protocolId: 'sctp', nodeId: access.id, fromRole: 'core5g', toRole: 'gnb', direction: 'down', message: 'INIT-ACK', detail: tr('Con cookie de estado', 'With state cookie'), payloadBytes: 60 });
      this.sendLater(delaySeconds + 0.1, { protocolId: 'sctp', nodeId: access.id, fromRole: 'gnb', toRole: 'core5g', direction: 'up', message: 'COOKIE-ECHO', detail: '', payloadBytes: 40 });
      this.sendLater(delaySeconds + 0.15, { protocolId: 'sctp', nodeId: access.id, fromRole: 'core5g', toRole: 'gnb', direction: 'down', message: 'COOKIE-ACK', detail: tr('Asociación establecida', 'Association established'), payloadBytes: 4 });
      this.sendLater(delaySeconds + 0.25, { ...base, fromRole: 'gnb', toRole: 'core5g', direction: 'up', message: 'NG SETUP REQUEST', detail: tr('S-NSSAI soportados: ', 'Supported S-NSSAI: ') + slices.map((slice) => `${slice.sst}/${slice.sliceDifferentiator}`).join(', ') });
      this.sendLater(delaySeconds + 0.3, { ...base, fromRole: 'core5g', toRole: 'gnb', direction: 'down', message: 'NG SETUP RESPONSE', detail: tr('AMF acepta el gNB', 'AMF accepts the gNB') });
      slices.forEach((slice, sliceIndex) => {
        this.sendLater(delaySeconds + 0.4 + sliceIndex * 0.1, {
          ...base,
          fromRole: 'core5g',
          toRole: 'gnb',
          direction: 'down',
          message: 'PDU SESSION RESOURCE SETUP REQUEST',
          detail: `S-NSSAI ${slice.sst}/${slice.sliceDifferentiator} (${slice.label}) · 5QI ${slice.fiveQi}`
        });
      });
      delaySeconds += STAGGER_SECONDS * 4;
    }
    this.scheduler.after(delaySeconds + 0.5, () => this.pushSlicingPolicy(settings, tr('configuración inicial', 'initial configuration')));
  }

  pushSlicingPolicy(settings, reason) {
    const slices = getSlicePlanView(settings.slicePlan).slices;
    for (const router of this.networkModel.routers) {
      for (const slice of slices) {
        const action =
          settings.slicingMode === 'none'
            ? tr('output:normal (cola única)', 'output:normal (single queue)')
            : settings.slicingMode === 'diffserv'
              ? tr(`set_queue:${slice.priorityRank} (prioridad estricta)`, `set_queue:${slice.priorityRank} (strict priority)`)
              : `set_queue:${slice.priorityRank}, meter:${slice.priorityRank} (${settings.sliceSharePercent[slice.id]} %)`;
        this.send({
          protocolId: 'openflow',
          fromRole: 'controller',
          toRole: 'router',
          nodeId: router.id,
          direction: 'down',
          message: 'FLOW_MOD',
          detail: `match ipv6, ip_dscp=${slice.dscp} → ${action} · ${reason}`,
          payloadBytes: 96
        });
      }
      if (settings.slicingMode === 'slicing') {
        this.send({
          protocolId: 'openflow',
          fromRole: 'controller',
          toRole: 'router',
          nodeId: router.id,
          direction: 'down',
          message: 'METER_MOD',
          detail: slices.map((slice) => `${slice.label} ${settings.sliceSharePercent[slice.id]} %`).join(' · '),
          payloadBytes: 64
        });
      }
    }
  }

  pushSegmentRoutingPolicy(isEnabled, settings) {
    const lowLatencyDscpValues = getSlicePlanView(settings.slicePlan)
      .slices.filter((slice) => slice.isLowLatency)
      .map((slice) => slice.dscp)
      .join(',');
    for (const router of this.networkModel.routers) {
      this.send({
        protocolId: 'openflow',
        fromRole: 'controller',
        toRole: 'router',
        nodeId: router.id,
        direction: 'down',
        message: 'FLOW_MOD',
        detail: isEnabled
          ? tr(`match ip_dscp=${lowLatencyDscpValues || '—'} → push SRH (Flex-Algo 128, mínima latencia)`, `match ip_dscp=${lowLatencyDscpValues || '—'} → push SRH (Flex-Algo 128, lowest latency)`)
          : tr(`match ip_dscp=${lowLatencyDscpValues || '—'} → retirar SRH (ruta IGP)`, `match ip_dscp=${lowLatencyDscpValues || '—'} → pop SRH (IGP route)`),
        payloadBytes: 120
      });
    }
  }

  notifyLinkState(link, isUp) {
    for (const nodeId of [link.source, link.target]) {
      if (this.networkModel.isRouter(nodeId)) {
        this.send({
          protocolId: 'openflow',
          fromRole: 'router',
          toRole: 'controller',
          nodeId,
          direction: 'up',
          message: 'PORT_STATUS',
          detail: tr(`Puerto hacia ${link.source === nodeId ? link.target : link.source}: ${isUp ? 'activo' : 'caído'}`, `Port towards ${link.source === nodeId ? link.target : link.source}: ${isUp ? 'up' : 'down'}`),
          payloadBytes: 80
        });
      }
    }
    for (const router of this.networkModel.routers) {
      this.sendLater(0.3, {
        protocolId: 'openflow',
        fromRole: 'controller',
        toRole: 'router',
        nodeId: router.id,
        direction: 'down',
        message: 'FLOW_MOD',
        detail: tr(`Recalcular salidas tras ${isUp ? 'recuperar' : 'perder'} ${link.id}`, `Recompute outputs after ${isUp ? 'recovering' : 'losing'} ${link.id}`),
        payloadBytes: 96
      });
    }
  }

  sendTelemetryRound(roundNumber) {
    for (const router of this.networkModel.routers) {
      this.send({
        protocolId: 'gnmi',
        fromRole: 'router',
        toRole: 'agent',
        nodeId: router.id,
        direction: 'up',
        message: 'SubscribeResponse',
        detail: tr('Contadores de colas, utilización y pérdidas por puerto', 'Queue, utilisation and loss counters per port'),
        payloadBytes: 420
      });
      if (roundNumber % 3 === 0) {
        this.send({
          protocolId: 'openflow',
          fromRole: 'controller',
          toRole: 'router',
          nodeId: router.id,
          direction: 'down',
          message: 'MULTIPART_REQUEST',
          detail: tr('Estadísticas de flujos y medidores', 'Flow and meter statistics'),
          payloadBytes: 16
        });
      }
    }
    if (roundNumber % 2 === 0) {
      for (const access of this.networkModel.accessNetworks.filter((node) => node.accessTechnology === '5g')) {
        this.send({
          protocolId: 'sctp',
          fromRole: 'core5g',
          toRole: 'gnb',
          nodeId: access.id,
          direction: 'down',
          message: 'HEARTBEAT',
          detail: tr('Comprobación del camino secundario de la asociación N2', 'Check of the secondary path of the N2 association'),
          payloadBytes: 24
        });
      }
    }
  }

  drainTransmissions() {
    const transmissions = this.pendingTransmissions;
    this.pendingTransmissions = [];
    return transmissions;
  }

  getSnapshot() {
    const totals = { control: 0, user: 0 };
    for (const bytes of this.bytesBySecond.values()) {
      totals.control += bytes.control;
      totals.user += bytes.user;
    }
    return {
      recentMessages: this.recentMessages.slice(-RECENT_MESSAGE_LIMIT),
      statsByProtocol: structuredClone(this.statsByProtocol),
      recentBytesByPlane: totals,
      byteWindowSeconds: BYTE_HISTORY_SECONDS
    };
  }
}
