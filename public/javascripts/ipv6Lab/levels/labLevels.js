import { createDefaultImageParameters } from '../catalog/microserviceCatalog.js';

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
  CONTAINERS: 'containers'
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
    title: 'IPv6 y Hop-by-Hop',
    topologyId: 'nivel-1-ipv6-hbh',
    capabilities: NO_ENGINE_EXTRAS,
    settings: { ...QUIET_SETTINGS, slicingMode: 'none', hopByHopSliceOption: true },
    sideTabs: [SIDE_TABS.SIMULATION, SIDE_TABS.TRAFFIC, SIDE_TABS.EDITOR],
    observatoryTabs: [OBSERVATORY_TABS.PACKET],
    options: ['hopByHopSliceOption'],
    features: [LEVEL_FEATURES.LOAD, LEVEL_FEATURES.LINK_FAILURES],
    lesson: {
      summary: 'Una red IPv6 sin controlador: cada router decide solo con su tabla de rutas. Sigue un paquete y mira qué hace cada router con su cabecera.',
      concepts: [
        'La cabecera IPv6 fija mide 40 bytes: Traffic Class (con el DSCP), Flow Label, Payload Length, Next Header, Hop Limit y dos direcciones de 128 bits.',
        'Las cabeceras de extensión se encadenan con Next Header. Hop-by-Hop (valor 0) va siempre la primera y es la única pensada para que la lean los routers del camino.',
        'Aquí la opción Hop-by-Hop lleva el identificador de slice (una propuesta del IETF): el router sabe a qué slice va el paquete sin abrir el transporte.',
        'Cada router baja el Hop Limit en 1 y busca el destino en su tabla de rutas (el prefijo más largo que coincide).'
      ],
      steps: [
        'Pulsa Iniciar y, en «Paquete IPv6», pulsa «Seguir un paquete»: verás qué hace cada router mientras el paquete avanza.',
        'Fíjate en el Hop Limit: empieza en 64 y baja en cada router.',
        'Desactiva «ID de slice en Hop-by-Hop»: la cadena pasa de IPv6 → Hop-by-Hop → transporte a IPv6 → transporte.',
        'En Tráfico, corta el enlace R1–R2 y sigue otro paquete: la ruta cambia y llegan más routers.'
      ]
    }
  },
  {
    id: 'manual-slicing',
    number: 2,
    title: 'Slicing configurado a mano',
    topologyId: 'nivel-2-slicing-manual',
    capabilities: NO_ENGINE_EXTRAS,
    settings: { ...QUIET_SETTINGS, slicingMode: 'none', hopByHopSliceOption: true },
    sideTabs: [SIDE_TABS.SIMULATION, SIDE_TABS.TRAFFIC, SIDE_TABS.SLICES, SIDE_TABS.EDITOR],
    observatoryTabs: [OBSERVATORY_TABS.SLICES, OBSERVATORY_TABS.PACKET],
    options: ['hopByHopSliceOption'],
    features: [LEVEL_FEATURES.ISOLATION_MODES, LEVEL_FEATURES.LOAD, LEVEL_FEATURES.SCENARIOS, LEVEL_FEATURES.LINK_FAILURES, LEVEL_FEATURES.SLICE_INSIGHT, LEVEL_FEATURES.LANES],
    lesson: {
      summary: 'Tú diseñas las slices: identificadores, marcado, cuota y SLA. Sin controlador, la misma configuración se escribe a mano en cada router.',
      concepts: [
        'Una slice se identifica con su S-NSSAI (SST + SD); su calidad de servicio 5G es el 5QI y en la red IP viaja como DSCP.',
        'Sin slicing todo comparte una cola FIFO; con DiffServ hay prioridades sin reserva; con slicing cada slice tiene capacidad garantizada y presta la que no usa.',
        'Dos slices con el mismo DSCP solo se distinguen si el ID de slice viaja en la cabecera Hop-by-Hop.',
        'Configurar a mano escala mal: cada cambio hay que repetirlo router por router (en el nivel 4 lo hará un controlador SDN).'
      ],
      steps: [
        'Inicia con «Sin slicing» y mira cómo la voz (URLLC) pierde paquetes en el enlace R1–R2.',
        'Cambia a «Network slicing» y compara las barras de reservado y ocupado bajo el grafo.',
        'En la pestaña Slices crea una slice nueva (por ejemplo «Juegos», SST 128), asígnale la voz y aplica.',
        'Pon a dos slices el mismo DSCP con y sin Hop-by-Hop y lee lo que dice la validación.'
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
      summary: 'La señalización 5G entre la estación base y el núcleo (NGAP) viaja sobre SCTP. Aquí solo hay SCTP: abre la asociación, envía mensajes, pierde paquetes y corta un camino.',
      concepts: [
        'SCTP abre una asociación en 4 pasos (INIT, INIT-ACK con cookie, COOKIE-ECHO, COOKIE-ACK): el servidor no guarda estado hasta el tercer mensaje.',
        'Un paquete SCTP lleva varios chunks: DATA (con TSN, stream y SSN), SACK, HEARTBEAT… Se pueden agrupar en el mismo paquete (bundling).',
        'Multistreaming: cada stream entrega en orden por su cuenta; una pérdida solo retiene su propio stream.',
        'Multihoming: cada extremo tiene varias direcciones. Los HEARTBEAT vigilan el camino de reserva y, tras varios fallos, la asociación cambia de camino sin cerrarse.'
      ],
      steps: [
        'En la pestaña SCTP pulsa «Abrir asociación» e Iniciar: mira los 4 pasos en el grafo y en el registro de chunks.',
        'Pulsa «Perder el siguiente paquete» y observa el SACK con huecos, la retransmisión rápida y qué stream queda retenido.',
        'Corta el camino principal: cuenta las retransmisiones y mira el cambio al camino secundario.',
        'Congela la vista y pulsa un paquete para ver sus chunks campo a campo.'
      ]
    }
  },
  {
    id: 'sdn-containers',
    number: 4,
    title: 'SDN, slicing y contenedores',
    topologyId: 'nivel-4-sdn-contenedores',
    capabilities: { controlPlane: true, cluster: true, orchestrationRules: false, agents: false },
    settings: {
      ...QUIET_SETTINGS,
      slicingMode: 'slicing',
      hopByHopSliceOption: true,
      declaredDeployments: [
        declaredDeployment('upf-borde-r1', 'upf-edge', 'R1'),
        declaredDeployment('cache-video-r2', 'video-cache', 'R2'),
        declaredDeployment('pasarela-iot-r1', 'iot-gateway', 'R1')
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
      LEVEL_FEATURES.CONTAINERS
    ],
    lesson: {
      summary: 'Ahora un controlador SDN en la nube programa las slices en todos los routers y un orquestador Kubernetes despliega los microservicios que el operador ha declarado.',
      concepts: [
        'Plano de control y plano de usuario se separan: OpenFlow (TCP 6653 con TLS) configura los routers; los datos no pasan por el controlador.',
        'El núcleo 5G habla con la estación base por NGAP sobre SCTP y con el UPF por PFCP sobre UDP.',
        'Los routers son nodos de un clúster: descargan imágenes y arrancan contenedores (pods) con CPU y memoria reservadas.',
        'Un UPF de borde acerca el plano de usuario; una caché de vídeo y una pasarela IoT reducen el tráfico hacia el núcleo.'
      ],
      steps: [
        'Inicia y mira en «Control y usuario» el arranque: OpenFlow, la asociación SCTP, NG SETUP y las políticas de slicing.',
        'En «Nube y contenedores» sigue cómo se descargan y arrancan los pods declarados.',
        'Cambia una cuota en la pestaña Slices: el controlador envía FLOW_MOD y METER_MOD a todos los routers a la vez.',
        'Activa «Fallos de contenedores» y observa cómo Kubernetes reinicia los pods caídos.'
      ]
    }
  },
  {
    id: 'programmable-containers',
    number: 5,
    title: 'Contenedores programables',
    topologyId: 'nivel-5-contenedores-programables',
    capabilities: { controlPlane: true, cluster: true, orchestrationRules: true, agents: false },
    settings: {
      ...QUIET_SETTINGS,
      slicingMode: 'slicing',
      hopByHopSliceOption: true,
      declaredDeployments: [declaredDeployment('cache-video-r2', 'video-cache', 'R2')],
      orchestrationRules: [
        {
          id: 'regla-1',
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
      LEVEL_FEATURES.CONTAINERS
    ],
    lesson: {
      summary: 'Tú programas la orquestación: despliega contenedores a mano, escribe manifiestos YAML o crea reglas que el orquestador ejecuta solo.',
      concepts: [
        'Un Deployment declara el estado deseado (imagen, nodo, réplicas, recursos y parámetros); Kubernetes crea o borra pods hasta que la realidad coincide.',
        'Cada réplica de una caché o pasarela atiende un máximo de tráfico: más réplicas, más capacidad (y más CPU y memoria ocupadas).',
        'Si un pod no cabe en su router se queda Pendiente hasta que haya sitio.',
        'Una regla «si métrica supera umbral durante X s, entonces acción» automatiza decisiones, pero solo las que tú has previsto.'
      ],
      steps: [
        'En Contenedores, cambia el ratio de aciertos de la caché de R2 y mira el efecto en el enlace R2–R4.',
        'Edita el manifiesto YAML para poner 3 réplicas y aplícalo: aparecen 3 pods.',
        'Pide más CPU de la que tiene un router y observa el estado Pendiente.',
        'Usa el escenario «Pico de vídeo» y mira cómo la regla de ejemplo despliega una caché en R1.'
      ]
    }
  },
  {
    id: 'agents',
    number: 6,
    title: 'Agentes zero-touch',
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
    features: Object.values(LEVEL_FEATURES),
    lesson: {
      summary: 'La red completa: agentes que observan la telemetría, deciden según sus parámetros, actúan y verifican el resultado. Todo lo de los niveles anteriores trabaja junto.',
      concepts: [
        'Bucle zero-touch: observar → razonar → actuar → verificar, y revertir si la acción empeora otra slice.',
        'Cada agente tiene reglas y umbrales: cuándo actuar, cuánto cambiar, límites (guardrails) y cómo verificar.',
        'Los agentes aquí son reglas reproducibles que imitan las decisiones que justificaría un agente de IA generativa.',
        'En «Transporte» se comparan SCTP, TCP, QUIC y UDP sobre esta misma red.'
      ],
      steps: [
        'Pon «Sin slicing» y lanza «Pico de vídeo»: mira las tarjetas de los agentes.',
        'En la pestaña Agentes baja el umbral de cumplimiento al 80 %: los agentes actúan más tarde.',
        'Desactiva la regla «Caché de vídeo» y compara.',
        'Activa «Agentes que se equivocan» y mira cómo los guardrails revierten la decisión.'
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
