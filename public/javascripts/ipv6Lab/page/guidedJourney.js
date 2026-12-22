import { DEPLOYMENT_STAGES, JOURNEY_KINDS } from '../engine/journeyStages.js';
import { IMPACT_KINDS } from '../engine/deploymentImpact.js';
import { LEVEL_FEATURES } from '../levels/labLevels.js';
import { StageStripView } from '../ui/stageStripView.js';
import { ImpactCard } from '../ui/impactCard.js';
import { RouterInsideView } from '../ui/routerInsideView.js';
import { DeploymentLauncher } from '../ui/deploymentLauncher.js';
import { DecisionHistory } from '../ui/decisionHistory.js';
import { LabNarrator } from '../ui/labNarrator.js';
import { DEPLOYMENT_STRIP, deploymentStageLabel, describeDeploymentJourney } from '../ui/deploymentJourneyText.js';
import { AGENT_STRIP, AGENTS_OFF_TEXT, QUIET_NETWORK_TEXT, agentStageLabel, describeAgentJourney } from '../ui/agentJourneyText.js';
import { tr } from '../../i18n/language.js';

const NEXT_STAGE_TEXT = tr('Siguiente etapa', 'Next stage');

// How each kind of journey names its stages and describes itself in the strip
const PRESENTATION_BY_KIND = {
  [JOURNEY_KINDS.DEPLOYMENT]: { strip: DEPLOYMENT_STRIP, labelOf: deploymentStageLabel, describe: describeDeploymentJourney },
  [JOURNEY_KINDS.AGENTS]: { strip: AGENT_STRIP, labelOf: agentStageLabel, describe: describeAgentJourney }
};

function describeDeploymentImpact(journey, trafficLabel) {
  const { without, now } = journey.impact;
  const reference = now ?? without;
  if (!reference) {
    return null;
  }
  const isLatency = reference.kind === IMPACT_KINDS.ACCESS_LATENCY;
  return {
    label: isLatency
      ? tr('Latencia de las sesiones de baja latencia', 'Latency of the low-latency sessions')
      : tr(`${trafficLabel} que sale de ${journey.nodeLabel} hacia el núcleo`, `${trafficLabel} leaving ${journey.nodeLabel} towards the core`),
    unit: isLatency ? 'ms' : 'Mbps',
    isLowerBetter: true,
    referenceLabel: tr('Sin él', 'Without'),
    before: without?.value ?? null,
    now: now?.value ?? null
  };
}

// The guided part of the stage from level 4 on: a deployment (levels 4 and 5) or a decision of the agents (level 6)
// told stage by stage, next to what is happening inside the router
export class GuidedJourney {
  constructor({ elements, stage, session, getDefinition, prepareToAdvance }) {
    this.elements = elements;
    this.stage = stage;
    this.session = session;
    this.getDefinition = getDefinition;
    this.prepareToAdvance = prepareToAdvance;
    this.kind = null;
    this.latestSnapshot = null;
    this.chosenRouterId = null;
    this.followedKey = null;

    this.strip = new StageStripView(elements.strip);
    this.launcher = new DeploymentLauncher(elements.launcher);
    this.impactCard = new ImpactCard(elements.impact);
    this.routerInside = new RouterInsideView(elements.routerInside, { onCrashRequested: (podId) => this.crash(podId) });
    this.decisionHistory = new DecisionHistory(elements.decisions);
    this.narrator = new LabNarrator(elements.narrator, {
      describeStage: (stageKey) => this.describeStage(stageKey),
      onStageChosen: (stageKey) => this.strip.focusStage(stageKey)
    });
    elements.advanceButton.addEventListener('click', () => this.advance());
    stage.topologyView.onNodeTap((nodeId) => this.chooseRouter(nodeId));
    session.on('snapshot', (snapshot) => this.update(snapshot));
    session.on('stage', (stageOutcome) => this.tellOutcome(stageOutcome));
    // Once it runs freely, the strip goes with whatever is happening
    session.on('running', (isRunning) => {
      if (this.isActive && isRunning && !session.isAdvancing) {
        this.strip.focusStage(null);
      }
    });
    session.on('playback', (speed) => stage.setPlayback({ isRunning: true, speed }));
    session.on('launch', (isAccepted) => this.tellLaunch(isAccepted));
  }

  get isActive() {
    return this.kind !== null;
  }

  configureForLevel(level) {
    this.kind = level.features.includes(LEVEL_FEATURES.AGENT_JOURNEY) ? JOURNEY_KINDS.AGENTS : level.features.includes(LEVEL_FEATURES.DEPLOYMENT_JOURNEY) ? JOURNEY_KINDS.DEPLOYMENT : null;
    this.elements.workspace.classList.toggle('has-guided-journey', this.isActive);
    this.reset();
  }

  reset() {
    this.latestSnapshot = null;
    this.chosenRouterId = null;
    this.followedKey = null;
    if (!this.isActive) {
      this.stage.setJourney(null);
      return;
    }
    this.strip.configure(PRESENTATION_BY_KIND[this.kind].strip);
    this.strip.focusStage(null);
    this.launcher.setRouters(this.getDefinition().nodes.filter((node) => node.type === 'router'));
    this.narrator.reset();
    this.stage.setJourney(null);
    this.impactCard.render(null);
    this.routerInside.render(null);
    this.decisionHistory.render([]);
    this.renderAdvanceButton(null);
  }

  describeStage(stageKey) {
    const { strip, labelOf } = PRESENTATION_BY_KIND[this.kind];
    return `${strip.labels.findIndex(({ key }) => key === stageKey) + 1} ${labelOf(stageKey)}`;
  }

  update(snapshot) {
    if (!this.isActive || !snapshot.journey) {
      return;
    }
    this.latestSnapshot = snapshot;
    const { journey } = snapshot;
    const followedKey = journey.podId ?? journey.card?.id ?? null;
    if (followedKey !== this.followedKey) {
      this.followedKey = followedKey;
      this.chosenRouterId = null;
      this.strip.focusStage(journey.podId && !this.session.isRunning ? DEPLOYMENT_STAGES.REQUESTED : null);
    }
    if (followedKey !== null || this.kind === JOURNEY_KINDS.AGENTS) {
      this.strip.render(PRESENTATION_BY_KIND[this.kind].describe(journey));
    }
    this.impactCard.render(this.describeImpact(journey));
    this.renderRouterInside();
    if (this.kind === JOURNEY_KINDS.AGENTS) {
      this.decisionHistory.render(snapshot.agents.cards.filter((card) => card.id !== journey.card?.id));
    }
    this.narrator.update(snapshot);
    this.stage.setJourney(journey);
    this.renderAdvanceButton(journey);
  }

  describeImpact(journey) {
    if (this.kind === JOURNEY_KINDS.AGENTS) {
      return journey.card?.metric ?? null;
    }
    return journey.podId ? describeDeploymentImpact(journey, journey.imageId === 'video-cache' ? tr('Vídeo', 'Video') : 'IoT') : null;
  }

  // The router of the journey, unless the student is looking inside another one
  renderRouterInside() {
    const { cluster, journey } = this.latestSnapshot;
    const journeyRouterIds = journey.nodeId ? [journey.nodeId] : journey.card?.targetIds ?? [];
    const shownNode = cluster.nodes.find((node) => node.id === this.chosenRouterId) ?? cluster.nodes.find((node) => journeyRouterIds.includes(node.id)) ?? cluster.nodes[0];
    this.routerInside.render(shownNode, { followedPodId: journey.podId, canCrash: true });
  }

  chooseRouter(nodeId) {
    if (this.isActive && this.latestSnapshot?.cluster.nodes.some((node) => node.id === nodeId) && !this.stage.isPointerOnPacket()) {
      this.chosenRouterId = nodeId;
      this.renderRouterInside();
    }
  }

  // Before the first deployment, once it serves traffic or when it does not fit, the button launches another one
  isLaunchDue(journey) {
    return this.kind === JOURNEY_KINDS.DEPLOYMENT && (!journey?.nextStage || journey.isBlocked);
  }

  renderAdvanceButton(journey) {
    const launchText = journey?.isBlocked ? tr('Probar en otro sitio', 'Try somewhere else') : journey?.podId ? tr('Desplegar otro', 'Deploy another') : tr('Desplegar', 'Deploy');
    this.elements.advanceButton.textContent = this.isLaunchDue(journey) ? launchText : NEXT_STAGE_TEXT;
  }

  advance() {
    this.prepareToAdvance();
    const journey = this.latestSnapshot?.journey;
    if (this.kind === JOURNEY_KINDS.AGENTS && !this.session.settings.zeroTouchEnabled) {
      this.narrator.tellNote(AGENTS_OFF_TEXT);
      this.strip.setIdleText(AGENTS_OFF_TEXT);
      return;
    }
    if (this.isLaunchDue(journey)) {
      const { imageId, nodeId } = this.launcher.choice;
      this.session.launchDeployment(imageId, nodeId);
      return;
    }
    this.strip.setIdleText(PRESENTATION_BY_KIND[this.kind].strip.idleText);
    this.strip.focusStage(null);
    this.session.advanceStage();
  }

  // The network cannot move on while it is being edited
  setEnabled(isEnabled) {
    this.elements.advanceButton.disabled = !isEnabled;
  }

  crash(podId) {
    this.strip.focusStage(null);
    this.session.crashContainer(podId);
  }

  tellLaunch(isAccepted) {
    if (!isAccepted) {
      this.narrator.tellNote(tr('Ya has declarado el máximo de réplicas de esa aplicación en ese router.', 'You have already declared the maximum number of replicas of that application on that router.'));
    }
  }

  tellOutcome({ reachedStage, stuckStage }) {
    if (!this.isActive) {
      return;
    }
    if (reachedStage) {
      this.strip.focusStage(reachedStage);
      this.narrator.tellNote(tr(`Etapa completada: ${PRESENTATION_BY_KIND[this.kind].labelOf(reachedStage)}.`, `Stage completed: ${PRESENTATION_BY_KIND[this.kind].labelOf(reachedStage)}.`), reachedStage);
    } else if (this.kind === JOURNEY_KINDS.AGENTS) {
      this.strip.setIdleText(QUIET_NETWORK_TEXT);
      this.narrator.tellNote(QUIET_NETWORK_TEXT);
    } else {
      this.strip.focusStage(stuckStage);
    }
  }
}
