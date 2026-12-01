import { ValidationReport } from '../../topology/validationReport.js';
import { TRAFFIC_TYPES } from './trafficTypes.js';
import { MAXIMUM_DSCP, describeDscp } from './dscpCodepoints.js';
import { MAXIMUM_SLICES, OPERATOR_SPECIFIC_SST_MINIMUM, STANDARD_SLICE_SERVICE_TYPES } from './slicePlan.js';

const SLICE_DIFFERENTIATOR_PATTERN = /^[0-9A-F]{6}$/;
const COLOR_PATTERN = /^#[0-9A-Fa-f]{6}$/;
const MAXIMUM_FIVE_QI = 255;

function isIntegerInRange(value, minimum, maximum) {
  return Number.isInteger(value) && value >= minimum && value <= maximum;
}

function validateIdentifiers(slice, report) {
  if (!isIntegerInRange(slice.sst, 1, 255)) {
    report.addError(`${slice.label}: el SST debe ser un entero entre 1 y 255.`);
  } else if (!STANDARD_SLICE_SERVICE_TYPES[slice.sst] && slice.sst < OPERATOR_SPECIFIC_SST_MINIMUM) {
    report.addWarning(`${slice.label}: el SST ${slice.sst} está reservado para valores estandarizados; un operador usa del ${OPERATOR_SPECIFIC_SST_MINIMUM} al 255.`);
  }
  if (!SLICE_DIFFERENTIATOR_PATTERN.test(slice.sliceDifferentiator)) {
    report.addError(`${slice.label}: el SD son 6 dígitos hexadecimales (por ejemplo 000001).`);
  }
  if (!isIntegerInRange(slice.fiveQi, 1, MAXIMUM_FIVE_QI)) {
    report.addError(`${slice.label}: el 5QI debe ser un entero entre 1 y ${MAXIMUM_FIVE_QI}.`);
  }
  if (!isIntegerInRange(slice.dscp, 0, MAXIMUM_DSCP)) {
    report.addError(`${slice.label}: el DSCP debe ser un entero entre 0 y ${MAXIMUM_DSCP} (6 bits).`);
  }
}

function validateTargets(slice, report) {
  const hasLatency = slice.latencyTargetMs !== null;
  const hasLoss = slice.lossTargetPercent !== null;
  if (hasLatency !== hasLoss) {
    report.addError(`${slice.label}: el SLA necesita latencia y pérdidas, o ninguna de las dos.`);
  }
  if (hasLatency && !(slice.latencyTargetMs > 0)) {
    report.addError(`${slice.label}: la latencia objetivo debe ser mayor que 0 ms.`);
  }
  if (hasLoss && !(slice.lossTargetPercent >= 0 && slice.lossTargetPercent <= 100)) {
    report.addError(`${slice.label}: las pérdidas objetivo van del 0 al 100 %.`);
  }
  if (!(slice.defaultSharePercent >= 0 && slice.defaultSharePercent <= 100)) {
    report.addError(`${slice.label}: la cuota va del 0 al 100 %.`);
  }
}

function findDuplicates(slices, getKey) {
  const firstSliceByKey = new Map();
  const duplicates = [];
  for (const slice of slices) {
    const key = getKey(slice);
    if (firstSliceByKey.has(key)) {
      duplicates.push([firstSliceByKey.get(key), slice]);
    } else {
      firstSliceByKey.set(key, slice);
    }
  }
  return duplicates;
}

// Two slices with the same DSCP are indistinguishable for a router unless the slice ID travels in Hop-by-Hop
export function validateSlicePlan(slicePlan, { isHopByHopEnabled = false } = {}) {
  const report = new ValidationReport();
  const slices = slicePlan.slices;
  if (slices.length === 0) {
    report.addError('Hace falta al menos una slice.');
    return report;
  }
  if (slices.length > MAXIMUM_SLICES) {
    report.addError(`Como mucho ${MAXIMUM_SLICES} slices.`);
  }
  for (const slice of slices) {
    if (!slice.label || !slice.label.trim()) {
      report.addError('Todas las slices necesitan un nombre.');
    }
    if (!COLOR_PATTERN.test(slice.color)) {
      report.addError(`${slice.label}: el color debe tener el formato #RRGGBB.`);
    }
    validateIdentifiers(slice, report);
    validateTargets(slice, report);
  }
  for (const [first, second] of findDuplicates(slices, (slice) => slice.label.trim().toLowerCase())) {
    report.addError(`Hay dos slices llamadas "${second.label}" (también ${first.label}).`);
  }
  for (const [first, second] of findDuplicates(slices, (slice) => `${slice.sst}/${slice.sliceDifferentiator}`)) {
    report.addError(`${first.label} y ${second.label} tienen el mismo S-NSSAI (SST ${first.sst} · SD ${first.sliceDifferentiator}): la red no las distinguiría.`);
  }
  for (const [first, second] of findDuplicates(slices, (slice) => slice.dscp)) {
    const text = `${first.label} y ${second.label} usan el mismo DSCP (${describeDscp(first.dscp)})`;
    if (isHopByHopEnabled) {
      report.addWarning(`${text}: los routers solo las distinguen gracias al ID de slice en Hop-by-Hop.`);
    } else {
      report.addError(`${text}: sin la opción Hop-by-Hop los routers no pueden separarlas. Cambia un DSCP o activa Hop-by-Hop.`);
    }
  }
  if (!slices.some((slice) => slice.defaultSharePercent > 0)) {
    report.addError('Al menos una slice necesita una cuota mayor que 0 %.');
  }
  const sliceIds = new Set(slices.map((slice) => slice.id));
  for (const trafficType of TRAFFIC_TYPES) {
    if (!sliceIds.has(slicePlan.sliceIdByTrafficType[trafficType.id])) {
      report.addError(`El tráfico "${trafficType.label}" no está asignado a ninguna slice.`);
    }
  }
  for (const slice of slices) {
    if (!TRAFFIC_TYPES.some((trafficType) => slicePlan.sliceIdByTrafficType[trafficType.id] === slice.id)) {
      report.addWarning(`${slice.label} no tiene tráfico asignado: reservará capacidad que solo prestará a las demás.`);
    }
  }
  return report;
}
