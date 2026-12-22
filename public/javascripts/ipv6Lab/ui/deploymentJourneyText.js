import { MICROSERVICES, POD_STATES } from '../catalog/microserviceCatalog.js';
import { DEPLOYMENT_STAGES, JOURNEY_KINDS, STAGE_ORDER_BY_KIND } from '../engine/journeyStages.js';
import { IMPACT_KINDS } from '../engine/deploymentImpact.js';
import { STAGE_STATES } from './stageStripView.js';
import { formatAmount } from './labFormat.js';
import { tr } from '../../i18n/language.js';

const NOTICEABLE_CHANGE = 0.05;

const STAGE_LABELS = {
  [DEPLOYMENT_STAGES.REQUESTED]: tr('Petición', 'Request'),
  [DEPLOYMENT_STAGES.SCHEDULED]: tr('Hueco', 'Room'),
  [DEPLOYMENT_STAGES.PULLED]: tr('Imagen', 'Image'),
  [DEPLOYMENT_STAGES.STARTED]: tr('Arranque', 'Start-up'),
  [DEPLOYMENT_STAGES.READY]: tr('Listo', 'Ready'),
  [DEPLOYMENT_STAGES.SERVING]: tr('Sirviendo', 'Serving')
};

export const DEPLOYMENT_STRIP = {
  title: tr('Sigue un despliegue', 'Follow a deployment'),
  labels: STAGE_ORDER_BY_KIND[JOURNEY_KINDS.DEPLOYMENT].map((key) => ({ key, label: STAGE_LABELS[key] })),
  idleText: tr(
    'Elige una aplicación y un router, pulsa «Desplegar» y después «Siguiente etapa»: verás cómo un deseo escrito en la nube acaba siendo un contenedor que atiende tráfico.',
    'Choose an application and a router, press “Deploy” and then “Next stage”: you will see how a wish written in the cloud ends up as a container serving traffic.'
  )
};

function describeRequest(journey, image) {
  return journey.replicaCount > 1
    ? tr(`Pides otra réplica de ${image.label} en ${journey.nodeLabel}: ahora quieres ${journey.replicaCount}. El orquestador compara el deseo con la realidad y crea el pod que falta.`, `You ask for another replica of ${image.label} on ${journey.nodeLabel}: now you want ${journey.replicaCount}. The orchestrator compares the wish with reality and creates the missing pod.`)
    : tr(`Pides ${image.label} en ${journey.nodeLabel}. El orquestador guarda ese deseo (un Deployment) y crea el pod, que todavía no tiene nada dentro.`, `You ask for ${image.label} on ${journey.nodeLabel}. The orchestrator stores that wish (a Deployment) and creates the pod, which has nothing inside yet.`);
}

function describeScheduling(journey, isDone) {
  const { requestedCpu, requestedMemory, freeCpu, freeMemory } = journey.resources;
  if (journey.isBlocked) {
    return tr(`No cabe en ${journey.nodeLabel}: pide ${requestedCpu} m de CPU y ${requestedMemory} MiB, y quedan libres ${freeCpu} m y ${freeMemory} MiB. Se queda Pendiente hasta que haya sitio. Elige otro router y pulsa «Probar en otro sitio».`, `It does not fit on ${journey.nodeLabel}: it requests ${requestedCpu} m of CPU and ${requestedMemory} MiB, and ${freeCpu} m and ${freeMemory} MiB are free. It stays Pending until there is room. Choose another router and press “Try somewhere else”.`);
  }
  return isDone
    ? tr(`Cabe en ${journey.nodeLabel}. El pod reserva ${requestedCpu} m de CPU (${formatAmount(requestedCpu / 1000)} núcleos) y ${requestedMemory} MiB: nadie más puede contar con ellos, los use o no.`, `It fits on ${journey.nodeLabel}. The pod reserves ${requestedCpu} m of CPU (${formatAmount(requestedCpu / 1000)} cores) and ${requestedMemory} MiB: nobody else can count on them, whether it uses them or not.`)
    : tr(`El planificador comprueba si en ${journey.nodeLabel} caben los ${requestedCpu} m de CPU y los ${requestedMemory} MiB que pide.`, `The scheduler checks whether the ${requestedCpu} m of CPU and ${requestedMemory} MiB it requests fit on ${journey.nodeLabel}.`);
}

function describePull(journey, image, isDone) {
  if (journey.isImageCached) {
    return tr(`${journey.nodeLabel} ya guardaba la imagen de otra réplica: se salta la descarga de ${image.imageSizeMB} MB.`, `${journey.nodeLabel} already kept the image from another replica: the ${image.imageSizeMB} MB download is skipped.`);
  }
  return isDone
    ? tr(`La imagen ${image.image} (${image.imageSizeMB} MB) ya está en ${journey.nodeLabel}. Se queda guardada: la próxima réplica no tendrá que descargarla.`, `The image ${image.image} (${image.imageSizeMB} MB) is now on ${journey.nodeLabel}. It stays there: the next replica will not have to download it.`)
    : tr(`${journey.nodeLabel} descarga la imagen ${image.image} (${image.imageSizeMB} MB) del registro de la nube: el programa y todo lo que necesita, en un paquete.`, `${journey.nodeLabel} pulls the image ${image.image} (${image.imageSizeMB} MB) from the registry in the cloud: the program and everything it needs, in one package.`);
}

function describeStart(journey, isDone) {
  if (journey.state === POD_STATES.CRASHED) {
    return tr(`El contenedor se ha caído y el tráfico vuelve a pasar sin él. Kubernetes lo reinicia solo, en el mismo router y sin descargar nada (reinicio n.º ${journey.restartCount}).`, `The container has crashed and traffic goes past without it again. Kubernetes restarts it on its own, on the same router and without downloading anything (restart no. ${journey.restartCount}).`);
  }
  return isDone
    ? tr('El programa ya está en marcha, pero todavía no le llega tráfico: antes tiene que responder a la prueba de disponibilidad (readiness).', 'The program is already running, but no traffic reaches it yet: first it has to answer the readiness probe.')
    : tr(`${journey.nodeLabel} crea el contenedor a partir de la imagen y arranca el programa, aislado del resto.`, `${journey.nodeLabel} creates the container from the image and starts the program, isolated from the rest.`);
}

function describeReadiness(journey, isDone) {
  return isDone
    ? tr(`${journey.nodeLabel} avisa a la nube: el pod está listo. Desde ahora el tráfico empieza a pasar por él.`, `${journey.nodeLabel} tells the cloud: the pod is ready. From now on traffic starts going through it.`)
    : tr('Kubernetes le pregunta cada poco si está listo para atender.', 'Kubernetes keeps asking it whether it is ready to serve.');
}

function describeService(journey) {
  const { without, now } = journey.impact;
  if (!now) {
    return tr(`Está en marcha, pero por ${journey.nodeLabel} no pasa tráfico que use esta aplicación: ocupa CPU y memoria sin aportar nada. Dónde se despliega importa.`, `It is running, but no traffic that uses this application goes through ${journey.nodeLabel}: it takes CPU and memory and adds nothing. Where it is deployed matters.`);
  }
  if (!without || Math.abs(without.value - now.value) < NOTICEABLE_CHANGE) {
    return tr('Está en marcha, pero no cambia nada: otro contenedor ya atendía ese tráfico, aquí o antes en el camino. Las réplicas se notan cuando falta capacidad o cuando una se cae.', 'It is running, but nothing changes: another container already served that traffic, here or earlier on the path. Replicas matter when capacity is short or when one of them crashes.');
  }
  const [valueWithout, currentValue] = [formatAmount(without.value), formatAmount(now.value)];
  if (now.kind === IMPACT_KINDS.ACCESS_LATENCY) {
    return tr(`Ya trabaja: la latencia de las sesiones de baja latencia es de ${currentValue} ms; sin él sería de ${valueWithout}, porque viajarían hasta el núcleo central.`, `It is at work: the latency of the low-latency sessions is ${currentValue} ms; without it it would be ${valueWithout}, because they would travel to the central core.`);
  }
  return now.trafficTypeId === 'video'
    ? tr(`Ya trabaja: de ${journey.nodeLabel} salen ${currentValue} Mbps de vídeo hacia el núcleo; sin la caché saldrían ${valueWithout}. El resto lo sirve ella desde aquí mismo.`, `It is at work: ${currentValue} Mbps of video leave ${journey.nodeLabel} towards the core; without the cache it would be ${valueWithout}. The cache serves the rest right here.`)
    : tr(`Ya trabaja: de ${journey.nodeLabel} salen ${currentValue} Mbps de telemetría IoT, agregados y comprimidos; sin ella saldrían ${valueWithout}.`, `It is at work: ${currentValue} Mbps of IoT telemetry leave ${journey.nodeLabel}, aggregated and compressed; without it it would be ${valueWithout}.`);
}

function describeStageText(stage, journey, isDone) {
  const image = MICROSERVICES[journey.imageId];
  switch (stage) {
    case DEPLOYMENT_STAGES.REQUESTED:
      return describeRequest(journey, image);
    case DEPLOYMENT_STAGES.SCHEDULED:
      return describeScheduling(journey, isDone);
    case DEPLOYMENT_STAGES.PULLED:
      return describePull(journey, image, isDone);
    case DEPLOYMENT_STAGES.STARTED:
      return describeStart(journey, isDone);
    case DEPLOYMENT_STAGES.READY:
      return describeReadiness(journey, isDone);
    default:
      return isDone ? describeService(journey) : tr('Empieza a recibir tráfico.', 'It starts receiving traffic.');
  }
}

function progressOf(stage, journey) {
  if (stage === DEPLOYMENT_STAGES.PULLED && journey.state === POD_STATES.PULLING) {
    return journey.stateProgress;
  }
  if (journey.state === POD_STATES.STARTING) {
    return stage === DEPLOYMENT_STAGES.STARTED ? Math.min(1, journey.stateProgress * 2) : Math.max(0, journey.stateProgress * 2 - 1);
  }
  return 0;
}

export function deploymentStageLabel(stage) {
  return STAGE_LABELS[stage];
}

// What the strip shows of the followed deployment: a summary and the state and explanation of each stage
export function describeDeploymentJourney(journey) {
  const stageOrder = STAGE_ORDER_BY_KIND[JOURNEY_KINDS.DEPLOYMENT];
  const toldIndex = stageOrder.indexOf(journey.toldStage);
  return {
    summary: tr(`${MICROSERVICES[journey.imageId].shortLabel} en ${journey.nodeLabel}`, `${MICROSERVICES[journey.imageId].shortLabel} on ${journey.nodeLabel}`),
    stages: stageOrder.map((key, index) => {
      if (index <= toldIndex) {
        return { key, state: STAGE_STATES.DONE, text: describeStageText(key, journey, true) };
      }
      if (index > toldIndex + 1) {
        return { key, state: STAGE_STATES.WAITING, text: '' };
      }
      const state = journey.isBlocked ? STAGE_STATES.BLOCKED : journey.state === POD_STATES.CRASHED ? STAGE_STATES.FAILED : STAGE_STATES.ACTIVE;
      return { key, state, progress: progressOf(key, journey), text: describeStageText(key, journey, false) };
    })
  };
}
