import { tr } from '../../i18n/language.js';

// S-NSSAI (SST + SD), 5QI and DSCP marking per slice. 3GPP standardises SST and 5QI (TS 23.501);
// the 5QI → DSCP mapping is operator configuration, here the usual one from RFC 4594.
export const SLICES = [
  {
    id: 'urllc',
    label: 'URLLC',
    name: tr('Baja latencia', 'Low latency'),
    sst: 2,
    sliceDifferentiator: '000001',
    fiveQi: 82,
    dscpName: 'EF',
    dscp: 46,
    color: '#E4572E',
    latencyTargetMs: 10,
    lossTargetPercent: 0.1,
    defaultSharePercent: 20,
    priorityRank: 1,
    isLowLatency: true
  },
  {
    id: 'embb',
    label: 'eMBB',
    name: tr('Banda ancha móvil', 'Mobile broadband'),
    sst: 1,
    sliceDifferentiator: '000001',
    fiveQi: 9,
    dscpName: 'AF41',
    dscp: 34,
    color: '#7B4FD6',
    latencyTargetMs: 50,
    lossTargetPercent: 1,
    defaultSharePercent: 50,
    priorityRank: 2,
    isLowLatency: false
  },
  {
    id: 'mmtc',
    label: 'mMTC',
    name: tr('IoT masivo', 'Massive IoT'),
    sst: 3,
    sliceDifferentiator: '000001',
    fiveQi: 9,
    dscpName: 'AF11',
    dscp: 10,
    color: '#2A9D8F',
    latencyTargetMs: 100,
    lossTargetPercent: 1,
    defaultSharePercent: 10,
    priorityRank: 3,
    isLowLatency: false
  },
  {
    id: 'default',
    label: 'Best effort',
    name: tr('Por defecto', 'Default'),
    sst: 1,
    sliceDifferentiator: 'FFFFFF',
    fiveQi: 9,
    dscpName: 'DF',
    dscp: 0,
    color: '#7A8794',
    latencyTargetMs: null,
    lossTargetPercent: null,
    defaultSharePercent: 20,
    priorityRank: 4,
    isLowLatency: false
  }
];

export const SLICE_BY_ID = Object.fromEntries(SLICES.map((slice) => [slice.id, slice]));

export const SLICES_BY_PRIORITY = [...SLICES].sort((first, second) => first.priorityRank - second.priorityRank);

// IPv6 Traffic Class = DSCP (6 bits) followed by ECN (2 bits)
export function toTrafficClass(dscp, ecnBits = 0) {
  return (dscp << 2) | ecnBits;
}

export function hasServiceLevelAgreement(slice) {
  return slice.latencyTargetMs !== null;
}

export function createDefaultSliceShares(slices = SLICES) {
  return Object.fromEntries(slices.map((slice) => [slice.id, slice.defaultSharePercent]));
}
