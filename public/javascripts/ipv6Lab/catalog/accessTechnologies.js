// Isolation models: 'reservation' = capacity reserved per slice, 'priority' = strict priority without reservation,
// 'contention' = shared medium with priority (WMM) and contention losses
export const ACCESS_TECHNOLOGIES = {
  '5g': {
    label: '5G',
    fullName: '5G SA (RAN + TN + CN)',
    color: '#E4572E',
    capacityMbps: 1000,
    baseLatencyMs: 4,
    urllcRadioLatencyMs: 1,
    isolation: 'reservation',
    isolationNote: 'El gNB reparte bloques de recursos radio (PRB) por slice; el UPF se puede anclar en el borde o en el núcleo.',
    linkLayer: '5G NR (SDAP/PDCP/RLC/MAC)',
    sliceMarkingByLinkLayer: { urllc: 'QFI 2 · mini-slot', embb: 'QFI 1', mmtc: 'QFI 3', default: 'QFI 9' },
    defaultDemandMbps: { video: 180, voice: 25, iot: 6, messaging: 12 },
    linkDefaults: { latencyMs: 2, bandwidthMbps: 10000, lossRate: 0.0001 }
  },
  ftth: {
    label: 'FTTH',
    fullName: 'FTTH GPON (2,5 Gbps)',
    color: '#2E9E5B',
    capacityMbps: 2500,
    baseLatencyMs: 1,
    isolation: 'reservation',
    isolationNote: 'La OLT asigna T-CONT y puertos GEM por servicio (DBA) y una VLAN por servicio: aislamiento fuerte.',
    linkLayer: 'GPON GEM + Ethernet 802.1Q',
    sliceMarkingByLinkLayer: { urllc: 'T-CONT 1 · VLAN 101', embb: 'T-CONT 3 · VLAN 102', mmtc: 'T-CONT 2 · VLAN 103', default: 'T-CONT 4 · VLAN 100' },
    defaultDemandMbps: { video: 300, voice: 15, iot: 2, messaging: 15 },
    linkDefaults: { latencyMs: 1, bandwidthMbps: 10000, lossRate: 0.0001 }
  },
  xdsl: {
    label: 'xDSL',
    fullName: 'VDSL2 (100 Mbps)',
    color: '#C98A12',
    capacityMbps: 100,
    baseLatencyMs: 8,
    isolation: 'priority',
    isolationNote: 'VLAN por servicio y prioridad 802.1p en el DSLAM: prioriza, pero no reserva capacidad.',
    linkLayer: 'VDSL2 PTM + PPPoE · 802.1Q',
    sliceMarkingByLinkLayer: { urllc: 'PCP 5', embb: 'PCP 4', mmtc: 'PCP 2', default: 'PCP 0' },
    defaultDemandMbps: { video: 55, voice: 6, iot: 1, messaging: 5 },
    linkDefaults: { latencyMs: 3, bandwidthMbps: 1000, lossRate: 0.0005 }
  },
  wifi: {
    label: 'WiFi',
    fullName: 'WiFi 6 (802.11ax)',
    color: '#1C8FB3',
    capacityMbps: 600,
    contentionEfficiency: 0.65,
    baseLatencyMs: 3,
    isolation: 'contention',
    isolationNote: 'Medio compartido por contienda: WMM da prioridad a voz y vídeo, pero no hay reserva ni aislamiento duro.',
    linkLayer: '802.11 QoS Data (WMM)',
    sliceMarkingByLinkLayer: { urllc: 'AC_VO', embb: 'AC_VI', mmtc: 'AC_BK', default: 'AC_BE' },
    defaultDemandMbps: { video: 150, voice: 15, iot: 6, messaging: 10 },
    linkDefaults: { latencyMs: 2, bandwidthMbps: 1000, lossRate: 0.0005 }
  }
};

export const DEFAULT_ACCESS_TECHNOLOGY = '5g';

export const UPF_PLACEMENTS = { edge: 'Borde (router de acceso)', central: 'Núcleo central' };

export function createDefaultFiveGConfiguration() {
  return {
    prbSharePercentBySlice: { urllc: 20, embb: 55, mmtc: 10, default: 15 },
    transportLatencyMs: 2,
    centralUpfLatencyMs: 12,
    upfPlacementBySlice: { urllc: 'edge', embb: 'central', mmtc: 'central', default: 'central' }
  };
}
