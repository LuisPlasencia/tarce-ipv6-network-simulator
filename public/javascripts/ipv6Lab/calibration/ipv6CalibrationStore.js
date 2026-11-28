import { createCalibrationStore } from '../../calibration/calibrationStore.js';

const ipv6CalibrationStore = createCalibrationStore('tarce.ipv6CalibrationProfile', '/slicing');

export function saveIpv6CalibrationProfile(calibrationProfile) {
  return ipv6CalibrationStore.save(calibrationProfile);
}

export function buildCalibratedIpv6LabUrl() {
  return ipv6CalibrationStore.buildCalibratedPageUrl();
}

export function takeRequestedIpv6CalibrationProfile() {
  return ipv6CalibrationStore.takeRequested();
}
