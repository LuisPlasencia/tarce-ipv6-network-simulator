import { RULE_METRICS, buildRuleDeploymentName } from '../catalog/orchestrationRuleCatalog.js';
import { DEPLOYMENT_ORIGINS, MICROSERVICES } from '../catalog/microserviceCatalog.js';

const RECENT_EVENT_LIMIT = 20;

function measure(condition, trafficState, cluster, networkModel) {
  switch (condition.metric) {
    case 'traffic-through-router':
      return trafficState.flows
        .filter((flow) => flow.trafficTypeId === condition.trafficTypeId && flow.path && flow.path.nodeIds.includes(condition.nodeId))
        .reduce((total, flow) => total + flow.demandMbps, 0);
    case 'link-utilization': {
      const linkResult = trafficState.linkResults[condition.linkId];
      return linkResult ? linkResult.utilization * 100 : null;
    }
    case 'slice-compliance': {
      const summary = trafficState.slices[condition.sliceId];
      return summary ? summary.compliancePercent : null;
    }
    case 'slice-latency': {
      const summary = trafficState.slices[condition.sliceId];
      return summary ? summary.latencyMs : null;
    }
    case 'router-cpu': {
      const router = networkModel.getNode(condition.nodeId);
      return router ? (100 * cluster.getUsage(condition.nodeId).cpuMillicores) / router.cpuMillicores : null;
    }
    default:
      return null;
  }
}

// Programmable orchestration: "IF metric comparator threshold FOR seconds THEN action". A rule fires once each time
// its condition becomes true and stays true long enough, then waits its cooldown before it can fire again
export class OrchestrationRuleEngine {
  constructor({ cluster, networkModel, getNow }) {
    this.cluster = cluster;
    this.networkModel = networkModel;
    this.getNow = getNow;
    this.rules = [];
    this.stateByRuleId = new Map();
    this.recentEvents = [];
  }

  setRules(rules) {
    this.rules = rules;
    const ruleIds = new Set(rules.map((rule) => rule.id));
    for (const ruleId of [...this.stateByRuleId.keys()]) {
      if (!ruleIds.has(ruleId)) {
        this.stateByRuleId.delete(ruleId);
      }
    }
  }

  addEvent(rule, text, kind = 'info') {
    this.recentEvents.push({ time: this.getNow(), ruleId: rule.id, text, kind });
    if (this.recentEvents.length > RECENT_EVENT_LIMIT) {
      this.recentEvents.shift();
    }
  }

  getState(ruleId) {
    if (!this.stateByRuleId.has(ruleId)) {
      this.stateByRuleId.set(ruleId, { currentValue: null, trueSince: null, hasFiredForCurrentEpisode: false, lastFiredTime: null, firedCount: 0 });
    }
    return this.stateByRuleId.get(ruleId);
  }

  evaluate(trafficState) {
    const now = this.getNow();
    for (const rule of this.rules) {
      const state = this.getState(rule.id);
      const value = measure(rule.condition, trafficState, this.cluster, this.networkModel);
      state.currentValue = value;
      const isTrue = value !== null && (rule.condition.comparator === '>' ? value > rule.condition.threshold : value < rule.condition.threshold);
      if (!isTrue || !rule.isEnabled) {
        state.trueSince = null;
        state.hasFiredForCurrentEpisode = false;
        continue;
      }
      if (state.trueSince === null) {
        state.trueSince = now;
      }
      const isSustained = now - state.trueSince >= rule.condition.durationSeconds;
      const isCoolingDown = state.lastFiredTime !== null && now - state.lastFiredTime < rule.cooldownSeconds;
      if (isSustained && !state.hasFiredForCurrentEpisode && !isCoolingDown) {
        state.hasFiredForCurrentEpisode = true;
        state.lastFiredTime = now;
        state.firedCount += 1;
        this.execute(rule, value);
      }
    }
  }

  execute(rule, value) {
    const { action } = rule;
    const image = MICROSERVICES[action.imageId];
    const node = this.networkModel.getNode(action.nodeId);
    if (!image || !node) {
      this.addEvent(rule, `${rule.id}: la acción apunta a una imagen o un router que no existen.`, 'error');
      return;
    }
    const metric = RULE_METRICS[rule.condition.metric];
    const trigger = `${rule.id} se cumple (${value.toFixed(1)} ${metric.unit})`;
    const deploymentName = buildRuleDeploymentName(action.imageId, action.nodeId);
    const existing = this.cluster.getDeployments().find((deployment) => deployment.name === deploymentName);
    if (action.type === 'remove') {
      if (existing) {
        this.cluster.deleteDeployment(deploymentName, `orden de ${rule.id}`);
        this.addEvent(rule, `${trigger}: se retira ${image.label} de ${node.label}.`, 'success');
      } else {
        this.addEvent(rule, `${trigger}, pero no hay ningún ${image.label} desplegado por reglas en ${node.label}.`, 'warning');
      }
      return;
    }
    if (action.type === 'deploy' && existing && existing.replicas >= action.replicas) {
      this.addEvent(rule, `${trigger}, pero ${deploymentName} ya está desplegado.`, 'warning');
      return;
    }
    this.cluster.applyDeployment({
      ...(existing || {}),
      name: deploymentName,
      imageId: action.imageId,
      nodeId: action.nodeId,
      replicas: action.replicas,
      origin: DEPLOYMENT_ORIGINS.RULE,
      reason: `orden de ${rule.id}`
    });
    this.addEvent(rule, `${trigger}: ${action.type === 'scale' ? 'escala' : 'despliega'} ${image.label} en ${node.label} a ${action.replicas} réplica(s).`, 'success');
  }

  getSnapshot() {
    const now = this.getNow();
    return {
      stateByRuleId: Object.fromEntries(
        this.rules.map((rule) => {
          const state = this.getState(rule.id);
          return [
            rule.id,
            {
              currentValue: state.currentValue,
              isConditionTrue: state.trueSince !== null,
              trueForSeconds: state.trueSince === null ? 0 : now - state.trueSince,
              firedCount: state.firedCount,
              lastFiredTime: state.lastFiredTime
            }
          ];
        })
      ),
      recentEvents: [...this.recentEvents]
    };
  }
}
