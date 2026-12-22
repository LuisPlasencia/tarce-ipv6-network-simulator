import { hasServiceLevelAgreement } from '../catalog/sliceCatalog.js';
import { getSlicePlanView } from '../catalog/slicePlan.js';
import { MICROSERVICES, createDefaultImageParameters } from '../catalog/microserviceCatalog.js';
import { createDefaultAgentConfiguration, describeGuardrails } from '../catalog/agentConfiguration.js';
import { formatDecimal } from '../ui/labFormat.js';
import { measureEdgeSessionLatencyMs, measureForwardedMbps } from './deploymentImpact.js';
import { tr } from '../../i18n/language.js';

const CARD_LIMIT = 25;
const SAME_METRIC_TOLERANCE = 0.5;

export const CARD_STATUSES = {
  PROPOSED: 'proposed',
  APPLIED: 'applied',
  VERIFIED: 'verified',
  ROLLED_BACK: 'rolled-back',
  NOT_IMPROVED: 'not-improved',
  OBSERVING: 'observing'
};

export const AGENTS = {
  orchestration: { label: tr('Agente de orquestación', 'Orchestration agent'), podId: 'orchestration-agent' },
  qos: { label: tr('Agente de slicing y QoS', 'Slicing and QoS agent'), podId: 'qos-agent' },
  trafficEngineering: { label: tr('Agente de encaminamiento', 'Routing agent'), podId: 'traffic-engineering-agent' }
};

function formatMs(value) {
  return value === null ? '—' : `${formatDecimal(value, 1)} ms`;
}

function getCompliance(trafficState, sliceId) {
  return trafficState.slices[sliceId].compliancePercent;
}

// How the page shows whether a decision about a slice worked
function createComplianceMetric(slice) {
  return {
    label: tr(`Tráfico de ${slice.label} que cumple su SLA`, `${slice.label} traffic that meets its SLA`),
    unit: '%',
    isLowerBetter: false,
    read: (trafficState) => getCompliance(trafficState, slice.id)
  };
}

function findViolatingSlices(trafficState, slicePlanView, complianceThresholdPercent) {
  return slicePlanView.slices
    .filter((slice) => {
      const compliance = getCompliance(trafficState, slice.id);
      return hasServiceLevelAgreement(slice) && compliance !== null && compliance < complianceThresholdPercent;
    })
    .sort((first, second) => getCompliance(trafficState, first.id) - getCompliance(trafficState, second.id));
}

// Video demand that crosses a link, after any cache earlier on the path
function computeVideoDemandOnLink(trafficState, linkId) {
  return trafficState.flows
    .filter((flow) => flow.trafficTypeId === 'video' && flow.path)
    .reduce((total, flow) => {
      const linkIndex = flow.path.links.findIndex((link) => link.id === linkId);
      return linkIndex < 0 ? total : total + flow.demandMbps * (flow.linkDemandFactors ? flow.linkDemandFactors[linkIndex] : 1);
    }, 0);
}

function describeSliceState(trafficState, slice) {
  const summary = trafficState.slices[slice.id];
  return tr(`${slice.label} cumple el SLA en el ${summary.compliancePercent.toFixed(0)} % de su tráfico (latencia media ${formatMs(summary.latencyMs)}, objetivo ${slice.latencyTargetMs} ms; pérdidas ${formatDecimal(summary.lossPercent, 2)} %)`, `${slice.label} meets the SLA for ${summary.compliancePercent.toFixed(0)} % of its traffic (mean latency ${formatMs(summary.latencyMs)}, target ${slice.latencyTargetMs} ms; loss ${formatDecimal(summary.lossPercent, 2)} %)`);
}

// Zero-touch closed loop: observe telemetry → reason → act through a closed action catalogue → verify → roll back if needed.
// The reasoning is rule-based to stay reproducible; it imitates the decisions a GenAI agent would justify in text.
export class ZeroTouchAgents {
  constructor({ networkModel, cluster, controlPlane, random, getNow, applySettingsChanges }) {
    this.networkModel = networkModel;
    this.cluster = cluster;
    this.controlPlane = controlPlane;
    this.random = random;
    this.getNow = getNow;
    this.applySettingsChanges = applySettingsChanges;
    this.cards = [];
    this.nextCardId = 1;
    this.lastActionTimeByRule = new Map();
    this.pendingVerifications = [];
    this.metricReaderByCardId = new Map();
    this.failedAttemptByAction = new Map();
    this.isHoldingDecisions = false;
    this.isDecisionRequested = false;
    this.heldDecision = null;
    this.lastNeededTimeByPodId = new Map();
    this.configuration = createDefaultAgentConfiguration();
    this.rulesById = {
      'edge-upf': (context) => this.proposeEdgeUpf(context),
      'activate-slicing': (context) => this.proposeSlicingActivation(context),
      'flex-algo': (context) => this.proposeFlexAlgo(context),
      rebalance: (context) => this.proposeShareRebalance(context),
      'video-cache': (context) => this.proposeVideoCache(context),
      'iot-gateway': (context) => this.proposeIotGateway(context),
      'scale-in': (context) => this.proposeScaleIn(context)
    };
  }

  get parameters() {
    return this.configuration.parameters;
  }

  addCard({ agent, ruleId, observation, reasoning, action, status, targetIds = [], metric = null }) {
    const card = {
      id: this.nextCardId++,
      time: this.getNow(),
      agentLabel: agent.label,
      ruleId,
      observation,
      reasoning,
      action,
      status,
      result: '',
      targetIds,
      metric: metric ? { label: metric.label, unit: metric.unit, isLowerBetter: metric.isLowerBetter, before: null, now: null } : null,
      appliedAt: null
    };
    if (metric) {
      this.metricReaderByCardId.set(card.id, metric.read);
    }
    this.cards.push(card);
    if (this.cards.length > CARD_LIMIT) {
      this.metricReaderByCardId.delete(this.cards.shift().id);
    }
    return card;
  }

  evaluate(trafficState, settings) {
    this.configuration = settings.agentConfiguration || createDefaultAgentConfiguration();
    const context = { trafficState, settings, slicePlanView: getSlicePlanView(settings.slicePlan) };
    this.processVerifications(context);
    this.trackNeededPods(trafficState);
    if (!settings.zeroTouchEnabled || this.isBusyWithGuidedDecision()) {
      return;
    }
    // Rules are tried in a fixed order and at most one acts per cycle
    for (const [ruleId, rule] of Object.entries(this.rulesById)) {
      if (!this.configuration.enabledRuleIds.includes(ruleId)) {
        continue;
      }
      const proposal = rule(context);
      if (!proposal || this.isCoolingDown(proposal.cooldownKey || proposal.ruleId) || this.hasAlreadyFailed(proposal, trafficState)) {
        continue;
      }
      this.lastActionTimeByRule.set(proposal.cooldownKey || proposal.ruleId, this.getNow());
      const card = this.addCard({ ...proposal, status: CARD_STATUSES.PROPOSED });
      this.measureCard(card, trafficState);
      this.heldDecision = { card, proposal };
      this.isDecisionRequested = false;
      if (!this.isHoldingDecisions) {
        this.applyHeldDecision();
      }
      return;
    }
  }

  // Guided by the student, the agents take one decision at a time and only when asked for the next one
  isBusyWithGuidedDecision() {
    return this.isHoldingDecisions && !this.isDecisionRequested;
  }

  requestDecision() {
    this.isDecisionRequested = true;
  }

  setHoldingDecisions(isHolding) {
    this.isHoldingDecisions = isHolding;
    if (!isHolding) {
      this.applyHeldDecision();
    }
  }

  applyHeldDecision() {
    if (!this.heldDecision) {
      return;
    }
    const { card, proposal } = this.heldDecision;
    this.heldDecision = null;
    card.status = CARD_STATUSES.APPLIED;
    card.appliedAt = this.getNow();
    proposal.apply();
    this.pendingVerifications.push({
      card,
      proposal,
      checkAfter: this.getNow() + this.parameters.verificationDelaySeconds,
      deadline: this.getNow() + this.parameters.verificationTimeoutSeconds
    });
  }

  // Crashes are only watched, not decided
  latestDecision() {
    return this.cards.findLast((card) => card.ruleId !== 'crash') ?? null;
  }

  measureCard(card, trafficState) {
    const read = this.metricReaderByCardId.get(card.id);
    if (!read) {
      return;
    }
    card.metric.now = read(trafficState);
    card.metric.before ??= card.metric.now;
  }

  // The metric of a decision is live until its result is settled
  refreshMetrics(trafficState) {
    for (const { card } of this.pendingVerifications) {
      this.measureCard(card, trafficState);
    }
  }

  verificationProgress(cardId) {
    const pending = this.pendingVerifications.find(({ card }) => card.id === cardId);
    if (!pending) {
      return 0;
    }
    return Math.min(1, (this.getNow() - pending.card.appliedAt) / (pending.checkAfter - pending.card.appliedAt));
  }

  isCoolingDown(ruleKey) {
    const lastActionTime = this.lastActionTimeByRule.get(ruleKey);
    return lastActionTime !== undefined && this.getNow() - lastActionTime < this.parameters.ruleCooldownSeconds;
  }

  // A decision that was rolled back is not tried again until its metric or something else in the network changes
  hasAlreadyFailed(proposal, trafficState) {
    const metricWhenItFailed = this.failedAttemptByAction.get(proposal.action);
    return metricWhenItFailed !== undefined && Math.abs(proposal.metric.read(trafficState) - metricWhenItFailed) < SAME_METRIC_TOLERANCE;
  }

  processVerifications(context) {
    const now = this.getNow();
    this.pendingVerifications = this.pendingVerifications.filter(({ card, proposal, checkAfter, deadline }) => {
      if (now < checkAfter) {
        return true;
      }
      const outcome = proposal.verify(context);
      if (outcome.isPending && now < deadline) {
        return true;
      }
      this.measureCard(card, context.trafficState);
      if (outcome.passed) {
        this.failedAttemptByAction.clear();
        card.status = 'verified';
      } else if (proposal.rollback) {
        proposal.rollback();
        this.failedAttemptByAction.set(proposal.action, card.metric.before);
        card.status = 'rolled-back';
      } else {
        card.status = 'not-improved';
      }
      card.result = outcome.text;
      return false;
    });
  }

  noteCrash(pod) {
    const image = MICROSERVICES[pod.imageId];
    const router = this.networkModel.getNode(pod.nodeId);
    this.addCard({
      agent: AGENTS.orchestration,
      ruleId: 'crash',
      observation: tr(`${image.label} se ha caído en ${router.label}.`, `${image.label} has crashed on ${router.label}.`),
      reasoning: tr('Kubernetes reinicia el contenedor por sí solo; mientras tanto el tráfico pierde el efecto de esa aplicación de red.', 'Kubernetes restarts the container on its own; meanwhile the traffic loses the effect of that network application.'),
      action: tr('Sin acción: vigilar el SLA hasta que el contenedor vuelva a estar en ejecución.', 'No action: watch the SLA until the container is running again.'),
      status: 'observing'
    });
  }

  // 5G sessions that ask for an edge UPF need the container on the edge router of their access network
  proposeEdgeUpf({ trafficState, slicePlanView }) {
    for (const access of this.networkModel.accessNetworks.filter((node) => node.fiveG)) {
      const routerId = this.networkModel.getEdgeRouterId(access.id);
      const edgeSlices = slicePlanView.slices.filter(
        (slice) =>
          access.fiveG.upfPlacementBySlice[slice.id] === 'edge' &&
          trafficState.flows.some((flow) => flow.accessId === access.id && flow.sliceId === slice.id)
      );
      if (!routerId || edgeSlices.length === 0 || this.cluster.findActivePod('upf-edge', routerId)) {
        continue;
      }
      const router = this.networkModel.getNode(routerId);
      const sliceNames = edgeSlices.map((slice) => slice.label).join(', ');
      return {
        agent: AGENTS.orchestration,
        ruleId: 'edge-upf',
        cooldownKey: `edge-upf:${access.id}`,
        observation: tr(`${access.label} pide UPF de borde para ${sliceNames}, pero no hay ninguno: el plano de usuario viaja al núcleo central (+${access.fiveG.centralUpfLatencyMs} ms).`, `${access.label} asks for an edge UPF for ${sliceNames}, but there is none: the user plane travels to the central core (+${access.fiveG.centralUpfLatencyMs} ms).`),
        reasoning: tr('Un UPF en el router de borde acorta el camino de los paquetes y es un contenedor pequeño (1 CPU, 1 GiB).', 'A UPF on the edge router shortens the packets\' path and is a small container (1 CPU, 1 GiB).'),
        targetIds: [routerId, access.id],
        metric: {
          label: tr(`Latencia de ${sliceNames} en ${access.label}`, `${sliceNames} latency on ${access.label}`),
          unit: 'ms',
          isLowerBetter: true,
          read: (currentState) => measureEdgeSessionLatencyMs(currentState, access)
        },
        action: tr(`Kubernetes: desplegar upf-edge en ${router.label}; al arrancar, PFCP para re-anclar las sesiones.`, `Kubernetes: deploy upf-edge on ${router.label}; once started, PFCP to re-anchor the sessions.`),
        apply: () => this.cluster.deploy('upf-edge', routerId, tr(`UPF de borde para ${access.label}`, `Edge UPF for ${access.label}`)),
        verify: () => {
          if (!this.cluster.isRunning('upf-edge', routerId)) {
            return { isPending: true, passed: false, text: tr('El contenedor no llegó a arrancar.', 'The container never started.') };
          }
          this.controlPlane.send({
            protocolId: 'pfcp',
            fromRole: 'core5g',
            toRole: 'router',
            nodeId: routerId,
            direction: 'down',
            message: 'SESSION MODIFICATION REQUEST',
            detail: tr(`Re-anclar ${sliceNames} de ${access.label} en el UPF de ${router.label}`, `Re-anchor ${sliceNames} of ${access.label} on the UPF of ${router.label}`),
            payloadBytes: 180
          });
          return { passed: true, text: tr(`UPF de borde en ejecución en ${router.label}: el tráfico de ${sliceNames} ya no pasa por el núcleo central.`, `Edge UPF running on ${router.label}: ${sliceNames} traffic no longer goes through the central core.`) };
        }
      };
    }
    return null;
  }

  proposeSlicingActivation({ trafficState, settings, slicePlanView }) {
    const { complianceThresholdPercent, minimumImprovementPoints } = this.parameters;
    const violatingSlices = findViolatingSlices(trafficState, slicePlanView, complianceThresholdPercent);
    if (settings.slicingMode === 'slicing' || violatingSlices.length === 0) {
      return null;
    }
    const worstSlice = violatingSlices[0];
    const complianceBefore = getCompliance(trafficState, worstSlice.id);
    const previousMode = settings.slicingMode;
    return {
      agent: AGENTS.qos,
      ruleId: 'activate-slicing',
      targetIds: this.networkModel.routers.map((router) => router.id),
      metric: createComplianceMetric(worstSlice),
      observation: describeSliceState(trafficState, worstSlice) + tr(` con ${previousMode === 'none' ? 'una cola compartida' : 'solo prioridades DiffServ'}.`, ` with ${previousMode === 'none' ? 'a shared queue' : 'DiffServ priorities only'}.`),
      reasoning:
        tr('El tráfico de un servicio está degradando a otro. Reservar capacidad por slice en cada salto aísla los servicios y presta lo que sobre.', 'One service\'s traffic is degrading another. Reserving capacity per slice on every hop isolates the services and lends whatever is spare.'),
      action: tr('Activar network slicing: FLOW_MOD (DSCP → cola del slice) y METER_MOD con las cuotas en todos los routers.', 'Turn on network slicing: FLOW_MOD (DSCP → slice queue) and METER_MOD with the shares on every router.'),
      apply: () => this.applySettingsChanges({ slicingMode: 'slicing' }),
      verify: ({ trafficState: currentState }) => {
        const complianceAfter = getCompliance(currentState, worstSlice.id) ?? 100;
        return {
          passed: complianceAfter >= Math.min(complianceThresholdPercent, complianceBefore + minimumImprovementPoints),
          text: tr(`${worstSlice.label}: cumplimiento del SLA del ${complianceBefore.toFixed(0)} % al ${complianceAfter.toFixed(0)} %.`, `${worstSlice.label}: SLA compliance from ${complianceBefore.toFixed(0)} % to ${complianceAfter.toFixed(0)} %.`)
        };
      },
      rollback: () => this.applySettingsChanges({ slicingMode: previousMode })
    };
  }

  proposeFlexAlgo({ trafficState, settings, slicePlanView }) {
    if (settings.flexAlgoEnabled) {
      return null;
    }
    const { complianceThresholdPercent, minimumImprovementPoints, propagationShareForFlexAlgoPercent } = this.parameters;
    const lowLatencySlice = findViolatingSlices(trafficState, slicePlanView, complianceThresholdPercent).find((slice) => slice.isLowLatency);
    if (!lowLatencySlice) {
      return null;
    }
    const compliance = getCompliance(trafficState, lowLatencySlice.id);
    const sliceFlows = trafficState.flows.filter((flow) => flow.sliceId === lowLatencySlice.id && flow.path);
    const propagationMs = Math.max(0, ...sliceFlows.map((flow) => flow.path.links.reduce((total, link) => total + link.latencyMs, 0)));
    const hasLinkDown = this.networkModel.getLinks().some((link) => !this.networkModel.isLinkUp(link.id));
    if (propagationMs < (propagationShareForFlexAlgoPercent / 100) * lowLatencySlice.latencyTargetMs && !hasLinkDown) {
      return null;
    }
    return {
      agent: AGENTS.trafficEngineering,
      ruleId: 'flex-algo',
      targetIds: this.networkModel.routers.map((router) => router.id),
      metric: createComplianceMetric(lowLatencySlice),
      observation: tr(`${describeSliceState(trafficState, lowLatencySlice)}; solo la propagación por la ruta IGP ya suma hasta ${formatDecimal(propagationMs, 1)} ms.`, `${describeSliceState(trafficState, lowLatencySlice)}; propagation along the IGP route alone already adds up to ${formatDecimal(propagationMs, 1)} ms.`),
      reasoning: tr(`La ruta IGP minimiza el coste por ancho de banda, no la latencia. Flex-Algo 128 calcula para ${lowLatencySlice.label} la ruta de menor retardo y SRv6 la impone con una lista de segmentos.`, `The IGP route minimises bandwidth cost, not latency. Flex-Algo 128 computes the lowest-delay route for ${lowLatencySlice.label} and SRv6 enforces it with a segment list.`),
      action: tr(`Activar Flex-Algo 128 para DSCP ${lowLatencySlice.dscp}: FLOW_MOD con push de cabecera SRH en los routers.`, `Turn on Flex-Algo 128 for DSCP ${lowLatencySlice.dscp}: FLOW_MOD pushing an SRH header on the routers.`),
      apply: () => this.applySettingsChanges({ flexAlgoEnabled: true }),
      verify: ({ trafficState: currentState }) => {
        const complianceAfter = getCompliance(currentState, lowLatencySlice.id) ?? 100;
        return {
          passed: complianceAfter >= compliance + minimumImprovementPoints || complianceAfter >= complianceThresholdPercent,
          text: tr(`${lowLatencySlice.label}: cumplimiento del ${compliance.toFixed(0)} % al ${complianceAfter.toFixed(0)} % con la ruta de mínima latencia.`, `${lowLatencySlice.label}: compliance from ${compliance.toFixed(0)} % to ${complianceAfter.toFixed(0)} % with the lowest-latency route.`)
        };
      },
      rollback: () => this.applySettingsChanges({ flexAlgoEnabled: false })
    };
  }

  // Moves reserved capacity from a slice with slack to a slice that loses traffic at its bottleneck link
  proposeShareRebalance({ trafficState, settings, slicePlanView }) {
    if (settings.slicingMode !== 'slicing') {
      return null;
    }
    const { complianceThresholdPercent, minimumImprovementPoints, shareStepPercent, minimumSharePercent, maximumSharePercent, mistakeProbabilityPercent } =
      this.parameters;
    const slices = slicePlanView.slices;
    const violatingSlice = findViolatingSlices(trafficState, slicePlanView, complianceThresholdPercent)[0];
    if (!violatingSlice) {
      return null;
    }
    const bottleneck = Object.entries(trafficState.linkResults)
      .filter(([, result]) => result.isUp && result.bySlice[violatingSlice.id] && result.bySlice[violatingSlice.id].lossRatio > 0.001)
      .sort(([, first], [, second]) => second.bySlice[violatingSlice.id].lossRatio - first.bySlice[violatingSlice.id].lossRatio)[0];
    if (!bottleneck) {
      return null;
    }
    const [linkId, linkResult] = bottleneck;
    const shares = settings.sliceSharePercent;
    const slackBySlice = Object.fromEntries(
      slices.map((slice) => {
        const neededPercent = ((linkResult.bySlice[slice.id] ? linkResult.bySlice[slice.id].demandMbps : 0) / linkResult.capacityMbps) * 100;
        return [slice.id, shares[slice.id] - neededPercent];
      })
    );
    let donorSlice = slices
      .filter(
        (slice) => slice.id !== violatingSlice.id && shares[slice.id] - shareStepPercent >= minimumSharePercent && slackBySlice[slice.id] >= shareStepPercent
      )
      .sort((first, second) => slackBySlice[second.id] - slackBySlice[first.id])[0];
    if (!donorSlice || shares[violatingSlice.id] + shareStepPercent > maximumSharePercent) {
      return null;
    }
    // With mistakes enabled the agent sometimes picks the wrong donor, so the guardrails have something to catch
    const isMistake = settings.agentErrorsEnabled && this.random.chance(mistakeProbabilityPercent / 100);
    if (isMistake) {
      const correctDonorId = donorSlice.id;
      donorSlice = slices.find((slice) => slice.id !== violatingSlice.id && slice.id !== correctDonorId && hasServiceLevelAgreement(slice));
      if (!donorSlice || shares[donorSlice.id] - shareStepPercent < minimumSharePercent) {
        return null;
      }
    }
    const previousShares = { ...shares };
    const newShares = {
      ...shares,
      [violatingSlice.id]: shares[violatingSlice.id] + shareStepPercent,
      [donorSlice.id]: shares[donorSlice.id] - shareStepPercent
    };
    const complianceBeforeBySlice = Object.fromEntries(slices.map((slice) => [slice.id, getCompliance(trafficState, slice.id)]));
    return {
      agent: AGENTS.qos,
      ruleId: 'rebalance',
      targetIds: [linkId],
      metric: createComplianceMetric(violatingSlice),
      observation: tr(`${describeSliceState(trafficState, violatingSlice)}; pierde paquetes en ${linkId}.`, `${describeSliceState(trafficState, violatingSlice)}; it loses packets on ${linkId}.`),
      reasoning: isMistake
        ? tr(`(Decisión errónea simulada) Tomar capacidad de ${donorSlice.label} sin comprobar que la necesita.`, `(Simulated wrong decision) Take capacity from ${donorSlice.label} without checking whether it needs it.`)
        : tr(`${donorSlice.label} tiene reservado más de lo que usa en ${linkId} (holgura de ${slackBySlice[donorSlice.id].toFixed(0)} puntos).`, `${donorSlice.label} has more reserved than it uses on ${linkId} (${slackBySlice[donorSlice.id].toFixed(0)} points of headroom).`),
      action: `METER_MOD: ${violatingSlice.label} ${shares[violatingSlice.id]} → ${newShares[violatingSlice.id]} %, ${donorSlice.label} ${shares[donorSlice.id]} → ${newShares[donorSlice.id]} %.`,
      apply: () => this.applySettingsChanges({ sliceSharePercent: newShares }),
      verify: ({ trafficState: currentState }) => {
        const newlyDegraded = slices.filter((slice) => {
          const before = complianceBeforeBySlice[slice.id];
          const after = getCompliance(currentState, slice.id);
          return before !== null && after !== null && after < before - minimumImprovementPoints;
        });
        const complianceAfter = getCompliance(currentState, violatingSlice.id) ?? 100;
        const improved =
          complianceAfter >= complianceBeforeBySlice[violatingSlice.id] + minimumImprovementPoints || complianceAfter >= complianceThresholdPercent;
        if (newlyDegraded.length > 0) {
          return { passed: false, text: tr(`Guardrail: ${newlyDegraded.map((slice) => slice.label).join(', ')} empeora; se restauran las cuotas anteriores.`, `Guardrail: ${newlyDegraded.map((slice) => slice.label).join(', ')} gets worse; the previous shares are restored.`) };
        }
        return {
          passed: improved,
          text: improved
            ? tr(`${violatingSlice.label}: cumplimiento del ${complianceBeforeBySlice[violatingSlice.id].toFixed(0)} % al ${complianceAfter.toFixed(0)} %.`, `${violatingSlice.label}: compliance from ${complianceBeforeBySlice[violatingSlice.id].toFixed(0)} % to ${complianceAfter.toFixed(0)} %.`)
            : tr(`Sin mejora suficiente en ${violatingSlice.label}; se restauran las cuotas.`, `Not enough improvement in ${violatingSlice.label}; the shares are restored.`)
        };
      },
      rollback: () => this.applySettingsChanges({ sliceSharePercent: previousShares })
    };
  }

  proposeVideoCache({ trafficState }) {
    const { highUtilizationPercent, videoDominancePercent } = this.parameters;
    const congestedLink = Object.entries(trafficState.linkResults)
      .filter(([linkId, result]) => {
        const videoDemand = computeVideoDemandOnLink(trafficState, linkId);
        return result.isUp && result.utilization >= highUtilizationPercent / 100 && videoDemand >= (videoDominancePercent / 100) * result.totalDemandMbps;
      })
      .sort(([, first], [, second]) => second.utilization - first.utilization)[0];
    if (!congestedLink) {
      return null;
    }
    const [linkId, linkResult] = congestedLink;
    const videoFlow = trafficState.flows
      .filter((flow) => flow.trafficTypeId === 'video' && flow.path && flow.path.links.some((link) => link.id === linkId))
      .sort((first, second) => second.demandMbps - first.demandMbps)[0];
    const routerId = videoFlow ? videoFlow.path.nodeIds[1] : null;
    if (!routerId || !this.networkModel.isRouter(routerId) || this.cluster.findActivePod('video-cache', routerId)) {
      return null;
    }
    const router = this.networkModel.getNode(routerId);
    const utilizationBefore = linkResult.utilization;
    return {
      agent: AGENTS.orchestration,
      ruleId: 'video-cache',
      cooldownKey: `video-cache:${routerId}`,
      targetIds: [linkId, routerId],
      metric: {
        label: tr(`Uso del enlace ${linkId}`, `Use of the ${linkId} link`),
        unit: '%',
        isLowerBetter: true,
        read: (currentState) => currentState.linkResults[linkId].utilization * 100
      },
      observation: tr(`${linkId} está al ${(utilizationBefore * 100).toFixed(0)} % y al menos el ${videoDominancePercent} % es vídeo.`, `${linkId} is at ${(utilizationBefore * 100).toFixed(0)} % and at least ${videoDominancePercent} % is video.`),
      reasoning: tr(`Muchos segmentos se repiten entre usuarios: una caché en ${router.label}, el router de borde que más vídeo envía por ese enlace, evitaría cargar el núcleo.`, `Many segments repeat across users: a cache on ${router.label}, the edge router sending the most video over that link, would spare the core.`),
      action: tr(`Kubernetes: desplegar video-cache en ${router.label} (1,5 CPU, 4 GiB).`, `Kubernetes: deploy video-cache on ${router.label} (1.5 CPU, 4 GiB).`),
      apply: () => this.cluster.deploy('video-cache', routerId, tr(`alivia ${linkId}`, `relieves ${linkId}`)),
      verify: ({ trafficState: currentState }) => {
        if (!this.cluster.isRunning('video-cache', routerId)) {
          return { isPending: true, passed: false, text: tr('La caché no llegó a arrancar.', 'The cache never started.') };
        }
        const utilizationAfter = currentState.linkResults[linkId].utilization;
        return {
          passed: utilizationAfter < utilizationBefore,
          text: tr(`${linkId}: del ${(utilizationBefore * 100).toFixed(0)} % al ${(utilizationAfter * 100).toFixed(0)} % de utilización.`, `${linkId}: from ${(utilizationBefore * 100).toFixed(0)} % to ${(utilizationAfter * 100).toFixed(0)} % utilisation.`)
        };
      }
    };
  }

  proposeIotGateway({ trafficState }) {
    const { iotGatewayThresholdMbps } = this.parameters;
    const iotDemandByRouter = new Map();
    for (const flow of trafficState.flows.filter((candidate) => candidate.trafficTypeId === 'iot' && candidate.path)) {
      const routerId = flow.path.nodeIds[1];
      iotDemandByRouter.set(routerId, (iotDemandByRouter.get(routerId) || 0) + flow.demandMbps);
    }
    for (const [routerId, iotDemandMbps] of iotDemandByRouter) {
      if (iotDemandMbps < iotGatewayThresholdMbps || !this.networkModel.isRouter(routerId) || this.cluster.findActivePod('iot-gateway', routerId)) {
        continue;
      }
      const router = this.networkModel.getNode(routerId);
      return {
        agent: AGENTS.orchestration,
        ruleId: 'iot-gateway',
        cooldownKey: `iot-gateway:${routerId}`,
        targetIds: [routerId],
        metric: {
          label: tr(`IoT que sale de ${router.label} hacia el núcleo`, `IoT leaving ${router.label} towards the core`),
          unit: 'Mbps',
          isLowerBetter: true,
          read: (currentState) => measureForwardedMbps(currentState, 'iot', routerId)
        },
        observation: tr(`${router.label} recibe ${formatDecimal(iotDemandMbps, 1)} Mbps de telemetría IoT en miles de mensajes pequeños.`, `${router.label} receives ${formatDecimal(iotDemandMbps, 1)} Mbps of IoT telemetry in thousands of small messages.`),
        reasoning: tr('Agregar y comprimir los mensajes en el borde reduce la cabecera por mensaje y los bytes hacia el centro de datos.', 'Aggregating and compressing messages at the edge cuts the per-message header and the bytes towards the data centre.'),
        action: tr(`Kubernetes: desplegar iot-gateway en ${router.label} (0,5 CPU, 512 MiB).`, `Kubernetes: deploy iot-gateway on ${router.label} (0.5 CPU, 512 MiB).`),
        apply: () => this.cluster.deploy('iot-gateway', routerId, tr('agregación de telemetría', 'telemetry aggregation')),
        verify: () =>
          this.cluster.isRunning('iot-gateway', routerId)
            ? {
                passed: true,
                text: tr(`Pasarela IoT en ${router.label}: un ${(100 * (1 - createDefaultImageParameters('iot-gateway').aggregationRatio)).toFixed(0)} % menos de bytes IoT hacia el núcleo.`, `IoT gateway on ${router.label}: ${(100 * (1 - createDefaultImageParameters('iot-gateway').aggregationRatio)).toFixed(0)} % fewer IoT bytes towards the core.`)
              }
            : { isPending: true, passed: false, text: tr('La pasarela no llegó a arrancar.', 'The gateway never started.') }
      };
    }
    return null;
  }

  // Remembers when each demand-reducing app was last useful, so idle ones can be removed
  trackNeededPods(trafficState) {
    const now = this.getNow();
    for (const pod of this.cluster.getPods()) {
      if (pod.imageId !== 'video-cache' && pod.imageId !== 'iot-gateway') {
        continue;
      }
      const trafficTypeId = pod.imageId === 'video-cache' ? 'video' : 'iot';
      const threshold = pod.imageId === 'video-cache' ? this.parameters.videoCacheMinimumDemandMbps : this.parameters.iotGatewayThresholdMbps / 2;
      const demandMbps = trafficState.flows
        .filter((flow) => flow.trafficTypeId === trafficTypeId && flow.path && flow.path.nodeIds[1] === pod.nodeId)
        .reduce((total, flow) => total + flow.demandMbps, 0);
      if (demandMbps >= threshold || !this.lastNeededTimeByPodId.has(pod.id)) {
        this.lastNeededTimeByPodId.set(pod.id, now);
      }
    }
  }

  // Only removes what the agents deployed themselves: declared deployments and rule deployments belong to people
  proposeScaleIn() {
    const now = this.getNow();
    const { scaleInIdleSeconds } = this.parameters;
    const idlePod = this.cluster
      .getPods()
      .find(
        (pod) =>
          pod.state === 'running' &&
          pod.origin === 'agent' &&
          this.lastNeededTimeByPodId.has(pod.id) &&
          now - this.lastNeededTimeByPodId.get(pod.id) >= scaleInIdleSeconds
      );
    if (!idlePod) {
      return null;
    }
    const image = MICROSERVICES[idlePod.imageId];
    const router = this.networkModel.getNode(idlePod.nodeId);
    const measureCpuPercent = () => (100 * this.cluster.getUsage(idlePod.nodeId).cpuMillicores) / router.cpuMillicores;
    const cpuPercentBefore = measureCpuPercent();
    return {
      agent: AGENTS.orchestration,
      ruleId: 'scale-in',
      cooldownKey: `scale-in:${idlePod.id}`,
      targetIds: [idlePod.nodeId],
      metric: { label: tr(`CPU reservada en ${router.label}`, `CPU reserved on ${router.label}`), unit: '%', isLowerBetter: true, read: measureCpuPercent },
      observation: tr(`${image.label} en ${router.label} lleva ${scaleInIdleSeconds} s sin tráfico suficiente.`, `${image.label} on ${router.label} has gone ${scaleInIdleSeconds} s without enough traffic.`),
      reasoning: tr('Mantener contenedores ociosos consume CPU y memoria del router que otras funciones podrían necesitar.', 'Keeping idle containers uses router CPU and memory that other functions might need.'),
      action: tr(`Kubernetes: retirar el despliegue ${idlePod.deploymentName} de ${router.label}.`, `Kubernetes: remove the ${idlePod.deploymentName} deployment from ${router.label}.`),
      apply: () => {
        this.lastNeededTimeByPodId.delete(idlePod.id);
        this.cluster.deleteDeployment(idlePod.deploymentName, tr('sin demanda', 'no demand'));
      },
      verify: () => ({
        passed: true,
        text: tr(`CPU reservada en ${router.label}: del ${cpuPercentBefore.toFixed(0)} % al ${measureCpuPercent().toFixed(0)} %.`, `CPU reserved on ${router.label}: from ${cpuPercentBefore.toFixed(0)} % to ${measureCpuPercent().toFixed(0)} %.`)
      })
    };
  }

  getSnapshot() {
    return { cards: this.cards.map((card) => ({ ...card })), guardrails: describeGuardrails(this.configuration) };
  }
}
