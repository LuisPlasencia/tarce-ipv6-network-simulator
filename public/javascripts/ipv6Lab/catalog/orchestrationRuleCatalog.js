import { DEPLOYABLE_IMAGE_IDS } from './microserviceCatalog.js';

// Metrics a rule can watch; "parameters" says which selector each one needs
export const RULE_METRICS = {
  'traffic-through-router': {
    label: 'Tráfico de un tipo que atraviesa un router',
    unit: 'Mbps',
    parameters: ['trafficTypeId', 'nodeId']
  },
  'link-utilization': { label: 'Utilización de un enlace', unit: '%', parameters: ['linkId'] },
  'slice-compliance': { label: 'Cumplimiento del SLA de una slice', unit: '%', parameters: ['sliceId'] },
  'slice-latency': { label: 'Latencia media de una slice', unit: 'ms', parameters: ['sliceId'] },
  'router-cpu': { label: 'CPU ocupada de un router', unit: '%', parameters: ['nodeId'] }
};

export const RULE_COMPARATORS = {
  '>': 'supera',
  '<': 'baja de'
};

export const RULE_ACTIONS = {
  deploy: { label: 'Desplegar', needsReplicas: true },
  scale: { label: 'Escalar a', needsReplicas: true },
  remove: { label: 'Retirar', needsReplicas: false }
};

export const DEFAULT_RULE_COOLDOWN_SECONDS = 10;
export const MAXIMUM_RULE_REPLICAS = 5;

export function createRule(ruleNumber, { nodeId, trafficTypeId = 'video' }) {
  return {
    id: `regla-${ruleNumber}`,
    isEnabled: true,
    condition: { metric: 'traffic-through-router', trafficTypeId, nodeId, linkId: null, sliceId: null, comparator: '>', threshold: 200, durationSeconds: 4 },
    action: { type: 'deploy', imageId: DEPLOYABLE_IMAGE_IDS.includes('video-cache') ? 'video-cache' : DEPLOYABLE_IMAGE_IDS[0], nodeId, replicas: 1 },
    cooldownSeconds: DEFAULT_RULE_COOLDOWN_SECONDS
  };
}

// Deployments created by a rule are named after the rule, image and node, so a later action finds them again
export function buildRuleDeploymentName(imageId, nodeId) {
  return `regla-${imageId}-${nodeId.toLowerCase()}`;
}
