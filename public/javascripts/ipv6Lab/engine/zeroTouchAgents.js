import { hasServiceLevelAgreement } from '../catalog/sliceCatalog.js';
import { getSlicePlanView } from '../catalog/slicePlan.js';
import { MICROSERVICES, createDefaultImageParameters } from '../catalog/microserviceCatalog.js';
import { createDefaultAgentConfiguration, describeGuardrails } from '../catalog/agentConfiguration.js';

const CARD_LIMIT = 25;

export const AGENTS = {
  orchestration: { label: 'Agente de orquestación', podId: 'orchestration-agent' },
  qos: { label: 'Agente de slicing y QoS', podId: 'qos-agent' },
  trafficEngineering: { label: 'Agente de encaminamiento', podId: 'traffic-engineering-agent' }
};

function formatMs(value) {
  return value === null ? '—' : `${value.toFixed(1)} ms`;
}

function getCompliance(trafficState, sliceId) {
  return trafficState.slices[sliceId].compliancePercent;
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
  return `${slice.label} cumple el SLA en el ${summary.compliancePercent.toFixed(0)} % de su tráfico (latencia media ${formatMs(summary.latencyMs)}, objetivo ${slice.latencyTargetMs} ms; pérdidas ${summary.lossPercent.toFixed(2)} %)`;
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

  addCard({ agent, ruleId, observation, reasoning, action, status }) {
    const card = {
      id: this.nextCardId++,
      time: this.getNow(),
      agentLabel: agent.label,
      ruleId,
      observation,
      reasoning,
      action,
      status,
      result: ''
    };
    this.cards.push(card);
    if (this.cards.length > CARD_LIMIT) {
      this.cards.shift();
    }
    return card;
  }

  evaluate(trafficState, settings) {
    this.configuration = settings.agentConfiguration || createDefaultAgentConfiguration();
    const context = { trafficState, settings, slicePlanView: getSlicePlanView(settings.slicePlan) };
    this.processVerifications(context);
    this.trackNeededPods(trafficState);
    if (!settings.zeroTouchEnabled) {
      return;
    }
    // Rules are tried in a fixed order and at most one acts per cycle
    for (const [ruleId, rule] of Object.entries(this.rulesById)) {
      if (!this.configuration.enabledRuleIds.includes(ruleId)) {
        continue;
      }
      const proposal = rule(context);
      if (!proposal || this.isCoolingDown(proposal.cooldownKey || proposal.ruleId)) {
        continue;
      }
      this.lastActionTimeByRule.set(proposal.cooldownKey || proposal.ruleId, this.getNow());
      const card = this.addCard({ ...proposal, status: 'applied' });
      proposal.apply();
      if (proposal.verify) {
        this.pendingVerifications.push({
          card,
          proposal,
          checkAfter: this.getNow() + this.parameters.verificationDelaySeconds,
          deadline: this.getNow() + this.parameters.verificationTimeoutSeconds
        });
      } else {
        card.status = 'verified';
      }
      return;
    }
  }

  isCoolingDown(ruleKey) {
    const lastActionTime = this.lastActionTimeByRule.get(ruleKey);
    return lastActionTime !== undefined && this.getNow() - lastActionTime < this.parameters.ruleCooldownSeconds;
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
      if (outcome.passed) {
        card.status = 'verified';
      } else if (proposal.rollback) {
        proposal.rollback();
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
      observation: `${image.label} se ha caído en ${router.label}.`,
      reasoning: 'Kubernetes reinicia el contenedor por sí solo; mientras tanto el tráfico pierde el efecto de esa aplicación de red.',
      action: 'Sin acción: vigilar el SLA hasta que el contenedor vuelva a estar en ejecución.',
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
        observation: `${access.label} pide UPF de borde para ${sliceNames}, pero no hay ninguno: el plano de usuario viaja al núcleo central (+${access.fiveG.centralUpfLatencyMs} ms).`,
        reasoning: 'Un UPF en el router de borde acorta el camino de los paquetes y es un contenedor pequeño (1 CPU, 1 GiB).',
        action: `Kubernetes: desplegar upf-edge en ${router.label}; al arrancar, PFCP para re-anclar las sesiones.`,
        apply: () => this.cluster.deploy('upf-edge', routerId, `UPF de borde para ${access.label}`),
        verify: () => {
          if (!this.cluster.isRunning('upf-edge', routerId)) {
            return { isPending: true, passed: false, text: 'El contenedor no llegó a arrancar.' };
          }
          this.controlPlane.send({
            protocolId: 'pfcp',
            fromRole: 'core5g',
            toRole: 'router',
            nodeId: routerId,
            direction: 'down',
            message: 'SESSION MODIFICATION REQUEST',
            detail: `Re-anclar ${sliceNames} de ${access.label} en el UPF de ${router.label}`,
            payloadBytes: 180
          });
          return { passed: true, text: `UPF de borde en ejecución en ${router.label}: ${sliceNames} ya no pasan por el núcleo central.` };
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
      observation: describeSliceState(trafficState, worstSlice) + ` con ${previousMode === 'none' ? 'una cola compartida' : 'solo prioridades DiffServ'}.`,
      reasoning:
        'El tráfico de un servicio está degradando a otro. Reservar capacidad por slice en cada salto aísla los servicios y presta lo que sobre.',
      action: 'Activar network slicing: FLOW_MOD (DSCP → cola del slice) y METER_MOD con las cuotas en todos los routers.',
      apply: () => this.applySettingsChanges({ slicingMode: 'slicing' }),
      verify: ({ trafficState: currentState }) => {
        const complianceAfter = getCompliance(currentState, worstSlice.id) ?? 100;
        return {
          passed: complianceAfter >= Math.min(complianceThresholdPercent, complianceBefore + minimumImprovementPoints),
          text: `${worstSlice.label}: cumplimiento del SLA del ${complianceBefore.toFixed(0)} % al ${complianceAfter.toFixed(0)} %.`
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
      observation: `${describeSliceState(trafficState, lowLatencySlice)}; solo la propagación por la ruta IGP ya suma hasta ${propagationMs.toFixed(1)} ms.`,
      reasoning: `La ruta IGP minimiza el coste por ancho de banda, no la latencia. Flex-Algo 128 calcula para ${lowLatencySlice.label} la ruta de menor retardo y SRv6 la impone con una lista de segmentos.`,
      action: `Activar Flex-Algo 128 para DSCP ${lowLatencySlice.dscp}: FLOW_MOD con push de cabecera SRH en los routers.`,
      apply: () => this.applySettingsChanges({ flexAlgoEnabled: true }),
      verify: ({ trafficState: currentState }) => {
        const complianceAfter = getCompliance(currentState, lowLatencySlice.id) ?? 100;
        return {
          passed: complianceAfter >= compliance + minimumImprovementPoints || complianceAfter >= complianceThresholdPercent,
          text: `${lowLatencySlice.label}: cumplimiento del ${compliance.toFixed(0)} % al ${complianceAfter.toFixed(0)} % con la ruta de mínima latencia.`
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
      observation: `${describeSliceState(trafficState, violatingSlice)}; pierde paquetes en ${linkId}.`,
      reasoning: isMistake
        ? `(Decisión errónea simulada) Tomar capacidad de ${donorSlice.label} sin comprobar que la necesita.`
        : `${donorSlice.label} tiene reservado más de lo que usa en ${linkId} (holgura de ${slackBySlice[donorSlice.id].toFixed(0)} puntos).`,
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
          return { passed: false, text: `Guardrail: ${newlyDegraded.map((slice) => slice.label).join(', ')} empeora; se restauran las cuotas anteriores.` };
        }
        return {
          passed: improved,
          text: improved
            ? `${violatingSlice.label}: cumplimiento del ${complianceBeforeBySlice[violatingSlice.id].toFixed(0)} % al ${complianceAfter.toFixed(0)} %.`
            : `Sin mejora suficiente en ${violatingSlice.label}; se restauran las cuotas.`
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
      observation: `${linkId} está al ${(utilizationBefore * 100).toFixed(0)} % y al menos el ${videoDominancePercent} % es vídeo.`,
      reasoning: `Muchos segmentos se repiten entre usuarios: una caché en ${router.label}, el router de borde que más vídeo envía por ese enlace, evitaría cargar el núcleo.`,
      action: `Kubernetes: desplegar video-cache en ${router.label} (1,5 CPU, 4 GiB).`,
      apply: () => this.cluster.deploy('video-cache', routerId, `alivia ${linkId}`),
      verify: ({ trafficState: currentState }) => {
        if (!this.cluster.isRunning('video-cache', routerId)) {
          return { isPending: true, passed: false, text: 'La caché no llegó a arrancar.' };
        }
        const utilizationAfter = currentState.linkResults[linkId].utilization;
        return {
          passed: utilizationAfter < utilizationBefore,
          text: `${linkId}: del ${(utilizationBefore * 100).toFixed(0)} % al ${(utilizationAfter * 100).toFixed(0)} % de utilización.`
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
        observation: `${router.label} recibe ${iotDemandMbps.toFixed(1)} Mbps de telemetría IoT en miles de mensajes pequeños.`,
        reasoning: 'Agregar y comprimir los mensajes en el borde reduce la cabecera por mensaje y los bytes hacia el centro de datos.',
        action: `Kubernetes: desplegar iot-gateway en ${router.label} (0,5 CPU, 512 MiB).`,
        apply: () => this.cluster.deploy('iot-gateway', routerId, 'agregación de telemetría'),
        verify: () =>
          this.cluster.isRunning('iot-gateway', routerId)
            ? {
                passed: true,
                text: `Pasarela IoT en ${router.label}: un ${(100 * (1 - createDefaultImageParameters('iot-gateway').aggregationRatio)).toFixed(0)} % menos de bytes IoT hacia el núcleo.`
              }
            : { isPending: true, passed: false, text: 'La pasarela no llegó a arrancar.' }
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
    return {
      agent: AGENTS.orchestration,
      ruleId: 'scale-in',
      cooldownKey: `scale-in:${idlePod.id}`,
      observation: `${image.label} en ${router.label} lleva ${scaleInIdleSeconds} s sin tráfico suficiente.`,
      reasoning: 'Mantener contenedores ociosos consume CPU y memoria del router que otras funciones podrían necesitar.',
      action: `Kubernetes: retirar el despliegue ${idlePod.deploymentName} de ${router.label}.`,
      apply: () => {
        this.lastNeededTimeByPodId.delete(idlePod.id);
        this.cluster.deleteDeployment(idlePod.deploymentName, 'sin demanda');
      }
    };
  }

  getSnapshot() {
    return { cards: this.cards.map((card) => ({ ...card })), guardrails: describeGuardrails(this.configuration) };
  }
}
