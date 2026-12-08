import { ValidationReport } from '../../topology/validationReport.js';
import { TRAFFIC_TYPES } from './trafficTypes.js';
import { MAXIMUM_DSCP, describeDscp } from './dscpCodepoints.js';
import { MAXIMUM_SLICES, OPERATOR_SPECIFIC_SST_MINIMUM, STANDARD_SLICE_SERVICE_TYPES } from './slicePlan.js';
import { tr } from '../../i18n/language.js';

const SLICE_DIFFERENTIATOR_PATTERN = /^[0-9A-F]{6}$/;
const COLOR_PATTERN = /^#[0-9A-Fa-f]{6}$/;
const MAXIMUM_FIVE_QI = 255;

function isIntegerInRange(value, minimum, maximum) {
  return Number.isInteger(value) && value >= minimum && value <= maximum;
}

function validateIdentifiers(slice, report) {
  if (!isIntegerInRange(slice.sst, 1, 255)) {
    report.addError(tr(`${slice.label}: el SST debe ser un entero entre 1 y 255.`, `${slice.label}: the SST must be an integer between 1 and 255.`));
  } else if (!STANDARD_SLICE_SERVICE_TYPES[slice.sst] && slice.sst < OPERATOR_SPECIFIC_SST_MINIMUM) {
    report.addWarning(tr(`${slice.label}: el SST ${slice.sst} está reservado para valores estandarizados; un operador usa del ${OPERATOR_SPECIFIC_SST_MINIMUM} al 255.`, `${slice.label}: SST ${slice.sst} is reserved for standardised values; an operator uses ${OPERATOR_SPECIFIC_SST_MINIMUM} to 255.`));
  }
  if (!SLICE_DIFFERENTIATOR_PATTERN.test(slice.sliceDifferentiator)) {
    report.addError(tr(`${slice.label}: el SD son 6 dígitos hexadecimales (por ejemplo 000001).`, `${slice.label}: the SD is 6 hexadecimal digits (for example 000001).`));
  }
  if (!isIntegerInRange(slice.fiveQi, 1, MAXIMUM_FIVE_QI)) {
    report.addError(tr(`${slice.label}: el 5QI debe ser un entero entre 1 y ${MAXIMUM_FIVE_QI}.`, `${slice.label}: the 5QI must be an integer between 1 and ${MAXIMUM_FIVE_QI}.`));
  }
  if (!isIntegerInRange(slice.dscp, 0, MAXIMUM_DSCP)) {
    report.addError(tr(`${slice.label}: el DSCP debe ser un entero entre 0 y ${MAXIMUM_DSCP} (6 bits).`, `${slice.label}: the DSCP must be an integer between 0 and ${MAXIMUM_DSCP} (6 bits).`));
  }
}

function validateTargets(slice, report) {
  const hasLatency = slice.latencyTargetMs !== null;
  const hasLoss = slice.lossTargetPercent !== null;
  if (hasLatency !== hasLoss) {
    report.addError(tr(`${slice.label}: el SLA necesita latencia y pérdidas, o ninguna de las dos.`, `${slice.label}: the SLA needs both latency and loss, or neither.`));
  }
  if (hasLatency && !(slice.latencyTargetMs > 0)) {
    report.addError(tr(`${slice.label}: la latencia objetivo debe ser mayor que 0 ms.`, `${slice.label}: the latency target must be greater than 0 ms.`));
  }
  if (hasLoss && !(slice.lossTargetPercent >= 0 && slice.lossTargetPercent <= 100)) {
    report.addError(tr(`${slice.label}: las pérdidas objetivo van del 0 al 100 %.`, `${slice.label}: the loss target goes from 0 to 100 %.`));
  }
  if (!(slice.defaultSharePercent >= 0 && slice.defaultSharePercent <= 100)) {
    report.addError(tr(`${slice.label}: la cuota va del 0 al 100 %.`, `${slice.label}: the share goes from 0 to 100 %.`));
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
    report.addError(tr('Hace falta al menos una slice.', 'At least one slice is needed.'));
    return report;
  }
  if (slices.length > MAXIMUM_SLICES) {
    report.addError(tr(`Como mucho ${MAXIMUM_SLICES} slices.`, `At most ${MAXIMUM_SLICES} slices.`));
  }
  for (const slice of slices) {
    if (!slice.label || !slice.label.trim()) {
      report.addError(tr('Todas las slices necesitan un nombre.', 'Every slice needs a name.'));
    }
    if (!COLOR_PATTERN.test(slice.color)) {
      report.addError(tr(`${slice.label}: el color debe tener el formato #RRGGBB.`, `${slice.label}: the colour must have the #RRGGBB format.`));
    }
    validateIdentifiers(slice, report);
    validateTargets(slice, report);
  }
  for (const [first, second] of findDuplicates(slices, (slice) => slice.label.trim().toLowerCase())) {
    report.addError(tr(`Hay dos slices llamadas "${second.label}" (también ${first.label}).`, `There are two slices called "${second.label}" (also ${first.label}).`));
  }
  for (const [first, second] of findDuplicates(slices, (slice) => `${slice.sst}/${slice.sliceDifferentiator}`)) {
    report.addError(tr(`${first.label} y ${second.label} tienen el mismo S-NSSAI (SST ${first.sst} · SD ${first.sliceDifferentiator}): la red no las distinguiría.`, `${first.label} and ${second.label} have the same S-NSSAI (SST ${first.sst} · SD ${first.sliceDifferentiator}): the network could not tell them apart.`));
  }
  for (const [first, second] of findDuplicates(slices, (slice) => slice.dscp)) {
    const text = tr(`${first.label} y ${second.label} usan el mismo DSCP (${describeDscp(first.dscp)})`, `${first.label} and ${second.label} use the same DSCP (${describeDscp(first.dscp)})`);
    if (isHopByHopEnabled) {
      report.addWarning(tr(`${text}: los routers solo las distinguen gracias al ID de slice en Hop-by-Hop.`, `${text}: the routers only tell them apart thanks to the slice ID in Hop-by-Hop.`));
    } else {
      report.addError(tr(`${text}: sin la opción Hop-by-Hop los routers no pueden separarlas. Cambia un DSCP o activa Hop-by-Hop.`, `${text}: without the Hop-by-Hop option the routers cannot separate them. Change a DSCP or turn on Hop-by-Hop.`));
    }
  }
  if (!slices.some((slice) => slice.defaultSharePercent > 0)) {
    report.addError(tr('Al menos una slice necesita una cuota mayor que 0 %.', 'At least one slice needs a share greater than 0 %.'));
  }
  const sliceIds = new Set(slices.map((slice) => slice.id));
  for (const trafficType of TRAFFIC_TYPES) {
    if (!sliceIds.has(slicePlan.sliceIdByTrafficType[trafficType.id])) {
      report.addError(tr(`El tráfico "${trafficType.label}" no está asignado a ninguna slice.`, `The "${trafficType.label}" traffic is not assigned to any slice.`));
    }
  }
  for (const slice of slices) {
    if (!TRAFFIC_TYPES.some((trafficType) => slicePlan.sliceIdByTrafficType[trafficType.id] === slice.id)) {
      report.addWarning(tr(`${slice.label} no tiene tráfico asignado: reservará capacidad que solo prestará a las demás.`, `${slice.label} has no traffic assigned: it will reserve capacity it will only lend to the others.`));
    }
  }
  return report;
}
