import { DEPLOYABLE_IMAGE_IDS } from './microserviceCatalog.js';
import { tr } from '../../i18n/language.js';

// Metrics a rule can watch; "parameters" says which selector each one needs
export const RULE_METRICS = {
  'traffic-through-router': {
    label: tr('Tráfico de un tipo que atraviesa un router', 'Traffic of one type crossing a router'),
    unit: 'Mbps',
    parameters: ['trafficTypeId', 'nodeId']
  },
  'link-utilization': { label: tr('Utilización de un enlace', 'Utilisation of a link'), unit: '%', parameters: ['linkId'] },
  'slice-compliance': { label: tr('Cumplimiento del SLA de una slice', 'SLA compliance of a slice'), unit: '%', parameters: ['sliceId'] },
  'slice-latency': { label: tr('Latencia media de una slice', 'Mean latency of a slice'), unit: 'ms', parameters: ['sliceId'] },
  'router-cpu': { label: tr('CPU ocupada de un router', 'CPU in use on a router'), unit: '%', parameters: ['nodeId'] }
};

export const RULE_COMPARATORS = {
  '>': tr('supera', 'exceeds'),
  '<': tr('baja de', 'drops below')
};

export const RULE_ACTIONS = {
  deploy: { label: tr('Desplegar', 'Deploy'), needsReplicas: true },
  scale: { label: tr('Escalar a', 'Scale to'), needsReplicas: true },
  remove: { label: tr('Retirar', 'Remove'), needsReplicas: false }
};

export const RULE_ID_PREFIX = tr('regla-', 'rule-');
export const DEFAULT_RULE_COOLDOWN_SECONDS = 10;
export const MAXIMUM_RULE_REPLICAS = 5;

export function createRule(ruleNumber, { nodeId, trafficTypeId = 'video' }) {
  return {
    id: `${RULE_ID_PREFIX}${ruleNumber}`,
    isEnabled: true,
    condition: { metric: 'traffic-through-router', trafficTypeId, nodeId, linkId: null, sliceId: null, comparator: '>', threshold: 200, durationSeconds: 4 },
    action: { type: 'deploy', imageId: DEPLOYABLE_IMAGE_IDS.includes('video-cache') ? 'video-cache' : DEPLOYABLE_IMAGE_IDS[0], nodeId, replicas: 1 },
    cooldownSeconds: DEFAULT_RULE_COOLDOWN_SECONDS
  };
}

// Deployments created by a rule are named after the rule, image and node, so a later action finds them again
export function buildRuleDeploymentName(imageId, nodeId) {
  return `${RULE_ID_PREFIX}${imageId}-${nodeId.toLowerCase()}`;
}
