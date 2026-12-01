import { createDefaultSliceShares } from './sliceCatalog.js';
import { createDefaultSlicePlan } from './slicePlan.js';
import { createDefaultAgentConfiguration } from './agentConfiguration.js';

export const SLICING_MODES = {
  none: { label: 'Sin slicing', description: 'Una única cola FIFO compartida por todo el tráfico.' },
  diffserv: { label: 'Solo DiffServ', description: 'Colas con prioridad estricta según DSCP, sin reserva de capacidad.' },
  slicing: { label: 'Network slicing', description: 'Capacidad reservada por slice en cada salto (reutilizable si sobra).' }
};

// What the engine simulates; each learning level switches parts off (no SDN, no containers, no agents...)
export function createFullCapabilities() {
  return { controlPlane: true, cluster: true, orchestrationRules: false, agents: true };
}

export function createDefaultLabSettings() {
  return {
    capabilities: createFullCapabilities(),
    slicePlan: createDefaultSlicePlan(),
    agentConfiguration: createDefaultAgentConfiguration(),
    declaredDeployments: [],
    orchestrationRules: [],
    seed: 7,
    slicingMode: 'slicing',
    sliceSharePercent: createDefaultSliceShares(),
    flexAlgoEnabled: false,
    hopByHopSliceOption: true,
    zeroTouchEnabled: true,
    agentErrorsEnabled: false,
    containerFailuresEnabled: false,
    loadMultiplier: 1
  };
}
