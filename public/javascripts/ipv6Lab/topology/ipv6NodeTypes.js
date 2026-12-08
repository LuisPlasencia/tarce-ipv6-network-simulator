import { tr } from '../../i18n/language.js';

export const IPV6_NODE_TYPES = {
  router: { label: tr('Router IPv6', 'IPv6 router') },
  access: { label: tr('Red de acceso', 'Access network') },
  server: { label: tr('Red de datos (DN)', 'Data network (DN)') },
  cloud: { label: tr('Nube (orquestación y control)', 'Cloud (orchestration and control)') }
};

export const CORE_LINK_DEFAULTS = { latencyMs: 4, bandwidthMbps: 1000, lossRate: 0.0001 };

export const DATA_NETWORK_LINK_DEFAULTS = { latencyMs: 2, bandwidthMbps: 10000, lossRate: 0 };

export const DEFAULT_ROUTER_RESOURCES = { cpuMillicores: 4000, memoryMiB: 8192 };

export const DEFAULT_CONTROL_CHANNEL_LATENCY_MS = 8;
