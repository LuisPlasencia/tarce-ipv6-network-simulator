import { createDefaultSliceShares } from './sliceCatalog.js';
import { createDefaultSlicePlan } from './slicePlan.js';
import { createDefaultAgentConfiguration } from './agentConfiguration.js';
import { tr } from '../../i18n/language.js';

export const SLICING_MODES = {
  none: { label: tr('Sin slicing', 'No slicing'), description: tr('Una única cola FIFO compartida por todo el tráfico.', 'A single FIFO queue shared by all traffic.') },
  diffserv: { label: tr('Solo DiffServ', 'DiffServ only'), description: tr('Colas con prioridad estricta según DSCP, sin reserva de capacidad.', 'Strict-priority queues by DSCP, with no capacity reservation.') },
  slicing: { label: 'Network slicing', description: tr('Capacidad reservada por slice en cada salto (reutilizable si sobra).', 'Capacity reserved per slice on every hop (reusable when spare).') }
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
