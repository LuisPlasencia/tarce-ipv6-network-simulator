import { createDefaultSliceShares } from './sliceCatalog.js';

export const SLICING_MODES = {
  none: { label: 'Sin slicing', description: 'Una única cola FIFO compartida por todo el tráfico.' },
  diffserv: { label: 'Solo DiffServ', description: 'Colas con prioridad estricta según DSCP, sin reserva de capacidad.' },
  slicing: { label: 'Network slicing', description: 'Capacidad reservada por slice en cada salto (reutilizable si sobra).' }
};

export function createDefaultLabSettings() {
  return {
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
