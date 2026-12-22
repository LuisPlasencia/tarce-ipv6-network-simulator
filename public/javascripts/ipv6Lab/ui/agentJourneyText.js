import { AGENT_STAGES, JOURNEY_KINDS, STAGE_ORDER_BY_KIND } from '../engine/journeyStages.js';
import { STAGE_STATES } from './stageStripView.js';
import { tr } from '../../i18n/language.js';

const STAGE_LABELS = {
  [AGENT_STAGES.OBSERVED]: tr('Observa', 'Observe'),
  [AGENT_STAGES.REASONED]: tr('Razona', 'Reason'),
  [AGENT_STAGES.ACTED]: tr('Actúa', 'Act'),
  [AGENT_STAGES.VERIFIED]: tr('Comprueba', 'Check')
};

export const AGENT_STRIP = {
  title: tr('Sigue a un agente', 'Follow an agent'),
  labels: STAGE_ORDER_BY_KIND[JOURNEY_KINDS.AGENTS].map((key) => ({ key, label: STAGE_LABELS[key] })),
  idleText: tr(
    'Pulsa «Siguiente etapa»: los agentes miran la red cada 2 segundos y, cuando algo va mal, observan, razonan, actúan y comprueban si ha servido. Nadie les da la orden.',
    'Press “Next stage”: the agents look at the network every 2 seconds and, when something goes wrong, they observe, reason, act and check whether it helped. Nobody gives them the order.'
  )
};

export const QUIET_NETWORK_TEXT = tr(
  'Los agentes no ven nada que puedan mejorar: siguen observando. Dales trabajo: en la pestaña «Tráfico» lanza «Pico de vídeo» o corta un enlace, y pulsa otra vez.',
  'The agents see nothing they can improve: they keep observing. Give them work: in the “Traffic” tab launch “Video peak” or cut a link, and press again.'
);
export const AGENTS_OFF_TEXT = tr(
  'Los agentes están desactivados. Actívalos en «Funciones de red» de la pestaña Simulación.',
  'The agents are off. Turn them on in “Network functions” on the Simulation tab.'
);

const RESULT_INTRODUCTIONS = {
  verified: tr('Ha funcionado y se queda así.', 'It worked and stays.'),
  'rolled-back': tr('No ha servido o ha empeorado a otros: el agente deshace el cambio.', 'It did not help or made others worse: the agent undoes the change.'),
  'not-improved': tr('No se nota mejora.', 'No improvement is noticed.')
};

function describeStageText(stage, card) {
  switch (stage) {
    case AGENT_STAGES.OBSERVED:
      return card.observation;
    case AGENT_STAGES.REASONED:
      return card.reasoning;
    case AGENT_STAGES.ACTED:
      return card.action;
    default:
      return card.result
        ? `${RESULT_INTRODUCTIONS[card.status] ?? ''} ${card.result}`.trim()
        : tr('Espera unos segundos y vuelve a medir: si no mejora, deshará el cambio.', 'It waits a few seconds and measures again: if it does not improve, it will undo the change.');
  }
}

export function agentStageLabel(stage) {
  return STAGE_LABELS[stage];
}

// What the strip shows of the decision being followed; without a decision the agents are observing
export function describeAgentJourney(journey) {
  const stageOrder = STAGE_ORDER_BY_KIND[JOURNEY_KINDS.AGENTS];
  const { card } = journey;
  const toldIndex = stageOrder.indexOf(journey.toldStage);
  return {
    summary: card ? card.agentLabel : tr('esperando una decisión', 'waiting for a decision'),
    stages: stageOrder.map((key, index) => {
      if (!card) {
        return { key, state: index === 0 ? STAGE_STATES.ACTIVE : STAGE_STATES.WAITING, text: '' };
      }
      const isRolledBack = key === AGENT_STAGES.VERIFIED && card.status === 'rolled-back';
      const state = index <= toldIndex ? (isRolledBack ? STAGE_STATES.FAILED : STAGE_STATES.DONE) : index === toldIndex + 1 ? STAGE_STATES.ACTIVE : STAGE_STATES.WAITING;
      return { key, state, progress: key === AGENT_STAGES.VERIFIED ? journey.verificationProgress : 0, text: state === STAGE_STATES.WAITING || (state === STAGE_STATES.ACTIVE && key !== AGENT_STAGES.VERIFIED) ? '' : describeStageText(key, card) };
    })
  };
}
