import { createDefaultImageParameters } from '../catalog/microserviceCatalog.js';
import { RULE_ID_PREFIX } from '../catalog/orchestrationRuleCatalog.js';
import { tr } from '../../i18n/language.js';

// Each level is a lesson: its network, what the engine simulates, which controls and views are shown,
// and a short explanation with things to try. Levels go from plain IPv6 to the full network with agents.
export const SIDE_TABS = { SIMULATION: 'simulation', TRAFFIC: 'traffic', SLICES: 'slices', SCTP: 'sctp', CONTAINERS: 'containers', AGENTS: 'agents', EDITOR: 'editor' };
export const OBSERVATORY_TABS = { SLICES: 'slices', CLOUD: 'cloud', AGENTS: 'agents', CONTROL: 'control', PACKET: 'packet', TRANSPORT: 'transport', SCTP: 'sctp' };

export const LEVEL_FEATURES = {
  ISOLATION_MODES: 'isolation-modes',
  LOAD: 'load',
  SCENARIOS: 'scenarios',
  LINK_FAILURES: 'link-failures',
  SLICE_INSIGHT: 'slice-insight',
  LANES: 'lanes',
  CONTROL_PLANE: 'control-plane',
  CONTAINERS: 'containers',
  GUIDED_JOURNEY: 'guided-journey',
  DEPLOYMENT_JOURNEY: 'deployment-journey',
  AGENT_JOURNEY: 'agent-journey'
};

const NO_ENGINE_EXTRAS = { controlPlane: false, cluster: false, orchestrationRules: false, agents: false };
const QUIET_SETTINGS = { zeroTouchEnabled: false, agentErrorsEnabled: false, containerFailuresEnabled: false, flexAlgoEnabled: false, loadMultiplier: 1 };

function declaredDeployment(name, imageId, nodeId, replicas = 1) {
  return { name, imageId, nodeId, replicas, parameters: createDefaultImageParameters(imageId) };
}

export const LAB_LEVELS = [
  {
    id: 'ipv6',
    number: 1,
    title: tr('IPv6 y Hop-by-Hop', 'IPv6 and Hop-by-Hop'),
    topologyId: 'nivel-1-ipv6-hbh',
    capabilities: NO_ENGINE_EXTRAS,
    settings: { ...QUIET_SETTINGS, slicingMode: 'none', hopByHopSliceOption: true },
    sideTabs: [SIDE_TABS.SIMULATION, SIDE_TABS.TRAFFIC, SIDE_TABS.EDITOR],
    observatoryTabs: [OBSERVATORY_TABS.PACKET],
    options: ['hopByHopSliceOption'],
    features: [LEVEL_FEATURES.LOAD, LEVEL_FEATURES.LINK_FAILURES],
    lesson: {
      summary: tr('Una red IPv6 sin controlador: cada router decide solo con su tabla de rutas. Sigue un paquete y mira qué hace cada router con su cabecera.', 'An IPv6 network without a controller: each router decides on its own with its routing table. Follow a packet and see what each router does with its header.'),
      concepts: [
        tr('La cabecera IPv6 fija mide 40 bytes: Traffic Class (con el DSCP), Flow Label, Payload Length, Next Header, Hop Limit y dos direcciones de 128 bits.', 'The fixed IPv6 header is 40 bytes long: Traffic Class (with the DSCP), Flow Label, Payload Length, Next Header, Hop Limit and two 128-bit addresses.'),
        tr('Las cabeceras de extensión se encadenan con Next Header. Hop-by-Hop (valor 0) va siempre la primera y es la única pensada para que la lean los routers del camino.', 'Extension headers are chained with Next Header. Hop-by-Hop (value 0) always goes first and is the only one meant to be read by the routers on the path.'),
        tr('Aquí la opción Hop-by-Hop lleva el identificador de slice (una propuesta del IETF): el router sabe a qué slice va el paquete sin abrir el transporte.', 'Here the Hop-by-Hop option carries the slice identifier (an IETF proposal): the router knows which slice the packet belongs to without opening the transport.'),
        tr('Cada router baja el Hop Limit en 1 y busca el destino en su tabla de rutas (el prefijo más largo que coincide).', 'Each router lowers the Hop Limit by 1 and looks up the destination in its routing table (the longest matching prefix).')
      ],
      steps: [
        tr('Pulsa Iniciar y, en «Paquete IPv6», pulsa «Seguir un paquete»: verás qué hace cada router mientras el paquete avanza.', 'Press Start and, in “IPv6 packet”, press “Follow a packet”: you will see what each router does as the packet moves on.'),
        tr('Fíjate en el Hop Limit: empieza en 64 y baja en cada router.', 'Watch the Hop Limit: it starts at 64 and drops at every router.'),
        tr('Desactiva «ID de slice en Hop-by-Hop»: la cadena pasa de IPv6 → Hop-by-Hop → transporte a IPv6 → transporte.', 'Turn off “Slice ID in Hop-by-Hop”: the chain goes from IPv6 → Hop-by-Hop → transport to IPv6 → transport.'),
        tr('En Tráfico, corta el enlace R1–R2 y sigue otro paquete: la ruta cambia y llegan más routers.', 'In Traffic, cut the R1–R2 link and follow another packet: the route changes and more routers appear.')
      ]
    }
  },
  {
    id: 'manual-slicing',
    number: 2,
    title: tr('Slicing configurado a mano', 'Manually configured slicing'),
    topologyId: 'nivel-2-slicing-manual',
    capabilities: NO_ENGINE_EXTRAS,
    settings: { ...QUIET_SETTINGS, slicingMode: 'none', hopByHopSliceOption: true },
    sideTabs: [SIDE_TABS.SIMULATION, SIDE_TABS.TRAFFIC, SIDE_TABS.SLICES, SIDE_TABS.EDITOR],
    observatoryTabs: [OBSERVATORY_TABS.SLICES, OBSERVATORY_TABS.PACKET],
    options: ['hopByHopSliceOption'],
    features: [LEVEL_FEATURES.ISOLATION_MODES, LEVEL_FEATURES.LOAD, LEVEL_FEATURES.SCENARIOS, LEVEL_FEATURES.LINK_FAILURES, LEVEL_FEATURES.SLICE_INSIGHT, LEVEL_FEATURES.LANES],
    lesson: {
      summary: tr('Tú diseñas las slices: identificadores, marcado, cuota y SLA. Sin controlador, la misma configuración se escribe a mano en cada router.', 'You design the slices: identifiers, marking, share and SLA. Without a controller, the same configuration is written by hand on every router.'),
      concepts: [
        tr('Una slice se identifica con su S-NSSAI (SST + SD); su calidad de servicio 5G es el 5QI y en la red IP viaja como DSCP.', 'A slice is identified by its S-NSSAI (SST + SD); its 5G quality of service is the 5QI and in the IP network it travels as DSCP.'),
        tr('Sin slicing todo comparte una cola FIFO; con DiffServ hay prioridades sin reserva; con slicing cada slice tiene capacidad garantizada y presta la que no usa.', 'Without slicing everything shares a FIFO queue; with DiffServ there are priorities without reservation; with slicing each slice has guaranteed capacity and lends what it does not use.'),
        tr('Dos slices con el mismo DSCP solo se distinguen si el ID de slice viaja en la cabecera Hop-by-Hop.', 'Two slices with the same DSCP can only be told apart if the slice ID travels in the Hop-by-Hop header.'),
        tr('Configurar a mano escala mal: cada cambio hay que repetirlo router por router (en el nivel 4 lo hará un controlador SDN).', 'Configuring by hand scales badly: every change must be repeated router by router (in level 4 an SDN controller will do it).')
      ],
      steps: [
        tr('Inicia con «Sin slicing» y mira cómo la voz (URLLC) pierde paquetes en el enlace R1–R2.', 'Start with “No slicing” and watch voice (URLLC) lose packets on the R1–R2 link.'),
        tr('Cambia a «Network slicing» y compara las barras de reservado y ocupado bajo el grafo.', 'Switch to “Network slicing” and compare the reserved and in-use bars under the graph.'),
        tr('En la pestaña Slices crea una slice nueva (por ejemplo «Juegos», SST 128), asígnale la voz y aplica.', 'On the Slices tab create a new slice (for example “Gaming”, SST 128), assign voice to it and apply.'),
        tr('Pon a dos slices el mismo DSCP con y sin Hop-by-Hop y lee lo que dice la validación.', 'Give two slices the same DSCP with and without Hop-by-Hop and read what the validation says.')
      ]
    }
  },
  {
    id: 'sctp',
    number: 3,
    title: 'SCTP',
    topologyId: 'nivel-3-sctp',
    capabilities: NO_ENGINE_EXTRAS,
    settings: { ...QUIET_SETTINGS, slicingMode: 'none', hopByHopSliceOption: false },
    sideTabs: [SIDE_TABS.SCTP, SIDE_TABS.SIMULATION, SIDE_TABS.EDITOR],
    observatoryTabs: [OBSERVATORY_TABS.SCTP],
    options: [],
    features: [],
    lesson: {
      summary: tr('La señalización 5G entre la estación base y el núcleo (NGAP) viaja sobre SCTP. Aquí solo hay SCTP: abre la asociación, envía mensajes, pierde paquetes y corta un camino.', '5G signalling between the base station and the core (NGAP) travels over SCTP. Here there is only SCTP: open the association, send messages, lose packets and cut a path.'),
      concepts: [
        tr('SCTP abre una asociación en 4 pasos (INIT, INIT-ACK con cookie, COOKIE-ECHO, COOKIE-ACK): el servidor no guarda estado hasta el tercer mensaje.', 'SCTP opens an association in 4 steps (INIT, INIT-ACK with a cookie, COOKIE-ECHO, COOKIE-ACK): the server keeps no state until the third message.'),
        tr('Un paquete SCTP lleva varios chunks: DATA (con TSN, stream y SSN), SACK, HEARTBEAT… Se pueden agrupar en el mismo paquete (bundling).', 'An SCTP packet carries several chunks: DATA (with TSN, stream and SSN), SACK, HEARTBEAT… They can be grouped in the same packet (bundling).'),
        tr('Multistreaming: cada stream entrega en orden por su cuenta; una pérdida solo retiene su propio stream.', 'Multistreaming: each stream delivers in order on its own; a loss only holds back its own stream.'),
        tr('Multihoming: cada extremo tiene varias direcciones. Los HEARTBEAT vigilan el camino de reserva y, tras varios fallos, la asociación cambia de camino sin cerrarse.', 'Multihoming: each endpoint has several addresses. HEARTBEATs watch the backup path and, after several failures, the association switches path without closing.')
      ],
      steps: [
        tr('En la pestaña SCTP pulsa «Abrir asociación» e Iniciar: mira los 4 pasos en el grafo y en el registro de chunks.', 'On the SCTP tab press “Open association” and Start: watch the 4 steps in the graph and in the chunk log.'),
        tr('Pulsa «Perder el siguiente paquete» y observa el SACK con huecos, la retransmisión rápida y qué stream queda retenido.', 'Press “Lose the next packet” and watch the SACK with gaps, the fast retransmission and which stream is held back.'),
        tr('Corta el camino principal: cuenta las retransmisiones y mira el cambio al camino secundario.', 'Cut the primary path: count the retransmissions and watch the switch to the secondary path.'),
        tr('Congela la vista y pulsa un paquete para ver sus chunks campo a campo.', 'Freeze the view and tap a packet to see its chunks field by field.')
      ]
    }
  },
  {
    id: 'sdn-containers',
    number: 4,
    title: tr('SDN, slicing y contenedores', 'SDN, slicing and containers'),
    topologyId: 'nivel-4-sdn-contenedores',
    capabilities: { controlPlane: true, cluster: true, orchestrationRules: false, agents: false },
    settings: {
      ...QUIET_SETTINGS,
      slicingMode: 'slicing',
      hopByHopSliceOption: true,
      declaredDeployments: [
        declaredDeployment(tr('upf-borde-r1', 'upf-edge-r1'), 'upf-edge', 'R1'),
        declaredDeployment(tr('cache-video-r2', 'video-cache-r2'), 'video-cache', 'R2'),
        declaredDeployment(tr('pasarela-iot-r1', 'iot-gateway-r1'), 'iot-gateway', 'R1')
      ]
    },
    sideTabs: [SIDE_TABS.SIMULATION, SIDE_TABS.TRAFFIC, SIDE_TABS.SLICES, SIDE_TABS.EDITOR],
    observatoryTabs: [OBSERVATORY_TABS.CONTROL, OBSERVATORY_TABS.CLOUD, OBSERVATORY_TABS.SLICES, OBSERVATORY_TABS.PACKET],
    options: ['hopByHopSliceOption', 'flexAlgoEnabled', 'containerFailuresEnabled'],
    features: [
      LEVEL_FEATURES.ISOLATION_MODES,
      LEVEL_FEATURES.LOAD,
      LEVEL_FEATURES.SCENARIOS,
      LEVEL_FEATURES.LINK_FAILURES,
      LEVEL_FEATURES.SLICE_INSIGHT,
      LEVEL_FEATURES.LANES,
      LEVEL_FEATURES.CONTROL_PLANE,
      LEVEL_FEATURES.CONTAINERS,
      LEVEL_FEATURES.GUIDED_JOURNEY,
      LEVEL_FEATURES.DEPLOYMENT_JOURNEY
    ],
    lesson: {
      summary: tr('Ahora un controlador SDN en la nube programa las slices en todos los routers y un orquestador Kubernetes despliega los microservicios que el operador ha declarado.', 'Now an SDN controller in the cloud programs the slices on every router and a Kubernetes orchestrator deploys the microservices the operator has declared.'),
      concepts: [
        tr('Plano de control y plano de usuario se separan: OpenFlow (TCP 6653 con TLS) configura los routers; los datos no pasan por el controlador.', 'Control plane and user plane are separated: OpenFlow (TCP 6653 with TLS) configures the routers; data does not go through the controller.'),
        tr('El núcleo 5G habla con la estación base por NGAP sobre SCTP y con el UPF por PFCP sobre UDP.', 'The 5G core talks to the base station with NGAP over SCTP and to the UPF with PFCP over UDP.'),
        tr('Los routers son nodos de un clúster: descargan imágenes y arrancan contenedores (pods) con CPU y memoria reservadas.', 'Routers are nodes of a cluster: they pull images and start containers (pods) with reserved CPU and memory.'),
        tr('Un UPF de borde acerca el plano de usuario; una caché de vídeo y una pasarela IoT reducen el tráfico hacia el núcleo.', 'An edge UPF brings the user plane closer; a video cache and an IoT gateway cut traffic towards the core.')
      ],
      steps: [
        tr('Inicia y mira en «Control y usuario» el arranque: OpenFlow, la asociación SCTP, NG SETUP y las políticas de slicing.', 'Start and watch the start-up in “Control and user”: OpenFlow, the SCTP association, NG SETUP and the slicing policies.'),
        tr('Pulsa «Desplegar» y después «Siguiente etapa» para seguir una caché de vídeo en R1 desde la petición hasta que sirve tráfico. Al terminar, pulsa «Tirarlo» y mira cómo Kubernetes la recupera.', 'Press “Deploy” and then “Next stage” to follow a video cache on R1 from the request until it serves traffic. When it is done, press “Crash it” and watch Kubernetes recover it.'),
        tr('Cambia una cuota en la pestaña Slices: el controlador envía FLOW_MOD y METER_MOD a todos los routers a la vez.', 'Change a share on the Slices tab: the controller sends FLOW_MOD and METER_MOD to every router at once.'),
        tr('Activa «Fallos de contenedores» y observa cómo Kubernetes reinicia los pods caídos.', 'Turn on “Container failures” and watch Kubernetes restart the crashed pods.')
      ]
    }
  },
  {
    id: 'programmable-containers',
    number: 5,
    title: tr('Contenedores programables', 'Programmable containers'),
    topologyId: 'nivel-5-contenedores-programables',
    capabilities: { controlPlane: true, cluster: true, orchestrationRules: true, agents: false },
    settings: {
      ...QUIET_SETTINGS,
      slicingMode: 'slicing',
      hopByHopSliceOption: true,
      declaredDeployments: [declaredDeployment(tr('cache-video-r2', 'video-cache-r2'), 'video-cache', 'R2')],
      orchestrationRules: [
        {
          id: `${RULE_ID_PREFIX}1`,
          isEnabled: true,
          condition: { metric: 'traffic-through-router', trafficTypeId: 'video', nodeId: 'R1', linkId: null, sliceId: null, comparator: '>', threshold: 400, durationSeconds: 4 },
          action: { type: 'deploy', imageId: 'video-cache', nodeId: 'R1', replicas: 1 },
          cooldownSeconds: 10
        }
      ]
    },
    sideTabs: [SIDE_TABS.SIMULATION, SIDE_TABS.CONTAINERS, SIDE_TABS.TRAFFIC, SIDE_TABS.SLICES, SIDE_TABS.EDITOR],
    observatoryTabs: [OBSERVATORY_TABS.CLOUD, OBSERVATORY_TABS.SLICES, OBSERVATORY_TABS.CONTROL, OBSERVATORY_TABS.PACKET],
    options: ['hopByHopSliceOption', 'flexAlgoEnabled', 'containerFailuresEnabled'],
    features: [
      LEVEL_FEATURES.ISOLATION_MODES,
      LEVEL_FEATURES.LOAD,
      LEVEL_FEATURES.SCENARIOS,
      LEVEL_FEATURES.LINK_FAILURES,
      LEVEL_FEATURES.SLICE_INSIGHT,
      LEVEL_FEATURES.LANES,
      LEVEL_FEATURES.CONTROL_PLANE,
      LEVEL_FEATURES.CONTAINERS,
      LEVEL_FEATURES.GUIDED_JOURNEY,
      LEVEL_FEATURES.DEPLOYMENT_JOURNEY
    ],
    lesson: {
      summary: tr('Tú programas la orquestación: despliega contenedores a mano, escribe manifiestos YAML o crea reglas que el orquestador ejecuta solo.', 'You program the orchestration: deploy containers by hand, write YAML manifests or create rules the orchestrator runs on its own.'),
      concepts: [
        tr('Un Deployment declara el estado deseado (imagen, nodo, réplicas, recursos y parámetros); Kubernetes crea o borra pods hasta que la realidad coincide.', 'A Deployment declares the desired state (image, node, replicas, resources and parameters); Kubernetes creates or deletes pods until reality matches.'),
        tr('Cada réplica de una caché o pasarela atiende un máximo de tráfico: más réplicas, más capacidad (y más CPU y memoria ocupadas).', 'Each replica of a cache or gateway serves a maximum amount of traffic: more replicas, more capacity (and more CPU and memory in use).'),
        tr('Si un pod no cabe en su router se queda Pendiente hasta que haya sitio.', 'If a pod does not fit on its router it stays Pending until there is room.'),
        tr('Una regla «si métrica supera umbral durante X s, entonces acción» automatiza decisiones, pero solo las que tú has previsto.', 'A rule “if metric exceeds threshold for X s, then action” automates decisions, but only the ones you have foreseen.')
      ],
      steps: [
        tr('En Contenedores, cambia el ratio de aciertos de la caché de R2 y mira el efecto en el enlace R2–R4.', 'In Containers, change the hit ratio of the R2 cache and watch the effect on the R2–R4 link.'),
        tr('Edita el manifiesto YAML para poner 3 réplicas y aplícalo: aparecen 3 pods.', 'Edit the YAML manifest to set 3 replicas and apply it: 3 pods appear.'),
        tr('Despliega dos veces la misma aplicación en R1: la segunda réplica no descarga la imagen. Sigue hasta que una no quepa y se quede Pendiente.', 'Deploy the same application on R1 twice: the second replica does not pull the image. Keep going until one does not fit and stays Pending.'),
        tr('Usa el escenario «Pico de vídeo» y mira cómo la regla de ejemplo despliega una caché en R1.', 'Use the “Video peak” scenario and watch the sample rule deploy a cache on R1.')
      ]
    }
  },
  {
    id: 'agents',
    number: 6,
    title: tr('Agentes zero-touch', 'Zero-touch agents'),
    topologyId: 'operador-multiacceso',
    capabilities: { controlPlane: true, cluster: true, orchestrationRules: false, agents: true },
    settings: { slicingMode: 'slicing', hopByHopSliceOption: true, zeroTouchEnabled: true, agentErrorsEnabled: false, containerFailuresEnabled: false, flexAlgoEnabled: false, loadMultiplier: 1 },
    sideTabs: [SIDE_TABS.SIMULATION, SIDE_TABS.AGENTS, SIDE_TABS.TRAFFIC, SIDE_TABS.SLICES, SIDE_TABS.EDITOR],
    observatoryTabs: [
      OBSERVATORY_TABS.AGENTS,
      OBSERVATORY_TABS.SLICES,
      OBSERVATORY_TABS.CLOUD,
      OBSERVATORY_TABS.CONTROL,
      OBSERVATORY_TABS.PACKET,
      OBSERVATORY_TABS.TRANSPORT
    ],
    options: ['flexAlgoEnabled', 'hopByHopSliceOption', 'zeroTouchEnabled', 'agentErrorsEnabled', 'containerFailuresEnabled'],
    features: Object.values(LEVEL_FEATURES).filter((feature) => feature !== LEVEL_FEATURES.DEPLOYMENT_JOURNEY),
    lesson: {
      summary: tr('La red completa: agentes que observan la telemetría, deciden según sus parámetros, actúan y verifican el resultado. Todo lo de los niveles anteriores trabaja junto.', 'The full network: agents that observe telemetry, decide according to their parameters, act and verify the result. Everything from the previous levels works together.'),
      concepts: [
        tr('Bucle zero-touch: observar → razonar → actuar → verificar, y revertir si la acción empeora otra slice.', 'Zero-touch loop: observe → reason → act → verify, and roll back if the action makes another slice worse.'),
        tr('Cada agente tiene reglas y umbrales: cuándo actuar, cuánto cambiar, límites (guardrails) y cómo verificar.', 'Each agent has rules and thresholds: when to act, how much to change, limits (guardrails) and how to verify.'),
        tr('Los agentes aquí son reglas reproducibles que imitan las decisiones que justificaría un agente de IA generativa.', 'The agents here are reproducible rules that mimic the decisions a generative AI agent would justify.'),
        tr('En «Transporte» se comparan SCTP, TCP, QUIC y UDP sobre esta misma red.', 'In “Transport” SCTP, TCP, QUIC and UDP are compared over this same network.')
      ],
      steps: [
        tr('Pon «Sin slicing», lanza «Pico de vídeo» y pulsa «Siguiente etapa»: sigue la decisión de un agente desde lo que observa hasta que comprueba el resultado.', 'Set “No slicing”, launch “Video peak” and press “Next stage”: follow an agent\'s decision from what it observes until it checks the result.'),
        tr('En la pestaña Agentes baja el umbral de cumplimiento al 80 %: los agentes actúan más tarde.', 'On the Agents tab lower the compliance threshold to 80 %: the agents act later.'),
        tr('Desactiva la regla «Caché de vídeo» y compara.', 'Turn off the “Video cache” rule and compare.'),
        tr('Activa «Agentes que se equivocan» y mira cómo los guardrails revierten la decisión.', 'Turn on “Agents that make mistakes” and watch the guardrails roll the decision back.')
      ]
    }
  }
];

export const LEVEL_BY_ID = Object.fromEntries(LAB_LEVELS.map((level) => [level.id, level]));
export const DEFAULT_LEVEL_ID = 'ipv6';
export const FULL_LEVEL_ID = 'agents';

export function findLevelByNumber(levelNumber) {
  return LAB_LEVELS.find((level) => level.number === levelNumber) || null;
}
