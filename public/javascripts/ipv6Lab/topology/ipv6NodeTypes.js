export const IPV6_NODE_TYPES = {
  router: { label: 'Router IPv6' },
  access: { label: 'Red de acceso' },
  server: { label: 'Red de datos (DN)' },
  cloud: { label: 'Nube (orquestación y control)' }
};

export const CORE_LINK_DEFAULTS = { latencyMs: 4, bandwidthMbps: 1000, lossRate: 0.0001 };

export const DATA_NETWORK_LINK_DEFAULTS = { latencyMs: 2, bandwidthMbps: 10000, lossRate: 0 };

export const DEFAULT_ROUTER_RESOURCES = { cpuMillicores: 4000, memoryMiB: 8192 };

export const DEFAULT_CONTROL_CHANNEL_LATENCY_MS = 8;
