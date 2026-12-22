import { tr } from '../../i18n/language.js';
import { PAYMENT_STAGES, PAYMENT_STAGE_ORDER } from '../engine/paymentStages.js';

const STAGE_LABELS = {
  [PAYMENT_STAGES.SIGNED]: tr('Firmado', 'Signed'),
  [PAYMENT_STAGES.HANDED_OVER]: tr('Entregado', 'Handed over'),
  [PAYMENT_STAGES.MEMPOOLS]: tr('Mempools', 'Mempools'),
  [PAYMENT_STAGES.PICKED]: tr('Elegido', 'Picked'),
  [PAYMENT_STAGES.SEALED]: tr('Sellado', 'Sealed'),
  [PAYMENT_STAGES.PAID]: tr('Cobrado', 'Paid'),
  [PAYMENT_STAGES.CONFIRMED]: tr('Confirmado', 'Confirmed')
};

export function stageNumber(stage) {
  return PAYMENT_STAGE_ORDER.indexOf(stage) + 1;
}

export function stageLabel(stage) {
  return STAGE_LABELS[stage];
}
