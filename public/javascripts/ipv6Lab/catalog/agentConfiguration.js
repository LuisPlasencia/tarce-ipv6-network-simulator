import { tr } from '../../i18n/language.js';

// Rules and tunable parameters of the simulated zero-touch agents. Every threshold the agents use lives here,
// so people can read how the agents are configured and change it
export const AGENT_RULES = [
  {
    id: 'edge-upf',
    agentId: 'orchestration',
    label: tr('UPF de borde', 'Edge UPF'),
    description: tr('Despliega un UPF en el router de borde cuando un acceso 5G pide anclar alguna slice en el borde.', 'Deploys a UPF on the edge router when a 5G access asks to anchor a slice at the edge.')
  },
  {
    id: 'activate-slicing',
    agentId: 'qos',
    label: tr('Activar slicing', 'Turn on slicing'),
    description: tr('Si una slice incumple su SLA con cola única o solo DiffServ, activa la reserva de capacidad por slice.', 'If a slice misses its SLA with a single queue or DiffServ only, turns on per-slice capacity reservation.')
  },
  {
    id: 'flex-algo',
    agentId: 'trafficEngineering',
    label: tr('Ruta de mínima latencia', 'Lowest-latency route'),
    description: tr('Si una slice de baja latencia incumple y la propagación pesa mucho (o hay enlaces caídos), activa Flex-Algo 128.', 'If a low-latency slice misses its SLA and propagation weighs a lot (or links are down), turns on Flex-Algo 128.')
  },
  {
    id: 'rebalance',
    agentId: 'qos',
    label: tr('Reequilibrar cuotas', 'Rebalance shares'),
    description: tr('Pasa cuota de una slice con holgura a la que pierde paquetes en su cuello de botella.', 'Moves share from a slice with headroom to the one losing packets at its bottleneck.')
  },
  {
    id: 'video-cache',
    agentId: 'orchestration',
    label: tr('Caché de vídeo', 'Video cache'),
    description: tr('Despliega una caché en el router de borde que más vídeo envía por un enlace congestionado.', 'Deploys a cache on the edge router that sends the most video over a congested link.')
  },
  {
    id: 'iot-gateway',
    agentId: 'orchestration',
    label: tr('Pasarela IoT', 'IoT gateway'),
    description: tr('Despliega una pasarela que agrega la telemetría cuando un router recibe mucho IoT.', 'Deploys a gateway that aggregates telemetry when a router receives a lot of IoT.')
  },
  {
    id: 'scale-in',
    agentId: 'orchestration',
    label: tr('Retirar contenedores ociosos', 'Remove idle containers'),
    description: tr('Quita cachés y pasarelas que llevan un tiempo sin tráfico suficiente.', 'Removes caches and gateways that have gone a while without enough traffic.')
  }
];

export const AGENT_PARAMETER_GROUPS = [tr('Cuándo actuar', 'When to act'), tr('Cuánto cambiar', 'How much to change'), 'Guardrails', tr('Verificación', 'Verification'), tr('Errores simulados', 'Simulated errors')];

export const AGENT_PARAMETERS = [
  {
    id: 'complianceThresholdPercent',
    group: tr('Cuándo actuar', 'When to act'),
    label: tr('Umbral de cumplimiento del SLA', 'SLA compliance threshold'),
    unit: '%',
    minimum: 50,
    maximum: 100,
    step: 1,
    defaultValue: 95,
    description: tr('Una slice incumple cuando menos de este porcentaje de su tráfico cumple su SLA.', 'A slice misses its SLA when less than this share of its traffic meets the SLA.')
  },
  {
    id: 'highUtilizationPercent',
    group: tr('Cuándo actuar', 'When to act'),
    label: tr('Enlace congestionado desde', 'Link congested from'),
    unit: '%',
    minimum: 50,
    maximum: 100,
    step: 5,
    defaultValue: 85,
    description: tr('Utilización a partir de la cual el agente de orquestación busca descargar un enlace.', 'Utilisation from which the orchestration agent tries to offload a link.')
  },
  {
    id: 'videoDominancePercent',
    group: tr('Cuándo actuar', 'When to act'),
    label: tr('Vídeo que justifica una caché', 'Video that justifies a cache'),
    unit: tr('% del enlace', '% of the link'),
    minimum: 10,
    maximum: 100,
    step: 5,
    defaultValue: 50,
    description: tr('Parte del tráfico del enlace congestionado que debe ser vídeo para pedir una caché.', 'Share of the congested link traffic that must be video to request a cache.')
  },
  {
    id: 'iotGatewayThresholdMbps',
    group: tr('Cuándo actuar', 'When to act'),
    label: tr('IoT que justifica una pasarela', 'IoT that justifies a gateway'),
    unit: 'Mbps',
    minimum: 1,
    maximum: 100,
    step: 1,
    defaultValue: 5,
    description: tr('Telemetría que debe entrar por un router para desplegar allí una pasarela IoT.', 'Telemetry that must enter a router to deploy an IoT gateway there.')
  },
  {
    id: 'propagationShareForFlexAlgoPercent',
    group: tr('Cuándo actuar', 'When to act'),
    label: tr('Peso de la propagación para Flex-Algo', 'Propagation weight for Flex-Algo'),
    unit: tr('% del objetivo', '% of the target'),
    minimum: 10,
    maximum: 100,
    step: 5,
    defaultValue: 40,
    description: tr('Si la propagación de la ruta IGP supera esta parte de la latencia objetivo, cambiar de ruta merece la pena.', 'If the propagation of the IGP route exceeds this part of the latency target, changing route is worth it.')
  },
  {
    id: 'shareStepPercent',
    group: tr('Cuánto cambiar', 'How much to change'),
    label: tr('Paso al mover cuota', 'Step when moving share'),
    unit: 'puntos',
    minimum: 1,
    maximum: 30,
    step: 1,
    defaultValue: 10,
    description: tr('Cuántos puntos de cuota pasa de una slice a otra en cada reequilibrio.', 'How many share points move from one slice to another in each rebalance.')
  },
  {
    id: 'scaleInIdleSeconds',
    group: tr('Cuánto cambiar', 'How much to change'),
    label: tr('Tiempo ocioso antes de retirar', 'Idle time before removal'),
    unit: 's',
    minimum: 10,
    maximum: 120,
    step: 5,
    defaultValue: 30,
    description: tr('Segundos sin tráfico suficiente para retirar una caché o una pasarela.', 'Seconds without enough traffic to remove a cache or a gateway.')
  },
  {
    id: 'videoCacheMinimumDemandMbps',
    group: tr('Cuánto cambiar', 'How much to change'),
    label: tr('Vídeo mínimo para mantener una caché', 'Minimum video to keep a cache'),
    unit: 'Mbps',
    minimum: 0,
    maximum: 500,
    step: 10,
    defaultValue: 50,
    description: tr('Por debajo de este vídeo la caché cuenta como ociosa.', 'Below this video the cache counts as idle.')
  },
  {
    id: 'minimumSharePercent',
    group: 'Guardrails',
    label: tr('Cuota mínima de una slice', 'Minimum share of a slice'),
    unit: '%',
    minimum: 0,
    maximum: 50,
    step: 1,
    defaultValue: 5,
    description: tr('El agente nunca deja una slice por debajo de esta cuota.', 'The agent never leaves a slice below this share.')
  },
  {
    id: 'maximumSharePercent',
    group: 'Guardrails',
    label: tr('Cuota máxima de una slice', 'Maximum share of a slice'),
    unit: '%',
    minimum: 20,
    maximum: 100,
    step: 5,
    defaultValue: 70,
    description: tr('El agente nunca da a una slice más de esta cuota.', 'The agent never gives a slice more than this share.')
  },
  {
    id: 'ruleCooldownSeconds',
    group: 'Guardrails',
    label: tr('Espera entre acciones de una regla', 'Wait between actions of a rule'),
    unit: 's',
    minimum: 2,
    maximum: 60,
    step: 1,
    defaultValue: 8,
    description: tr('Evita que una regla actúe una y otra vez antes de ver el efecto de su acción anterior.', 'Stops a rule from acting again and again before it sees the effect of its previous action.')
  },
  {
    id: 'verificationDelaySeconds',
    group: tr('Verificación', 'Verification'),
    label: tr('Espera antes de verificar', 'Wait before verifying'),
    unit: 's',
    minimum: 2,
    maximum: 30,
    step: 1,
    defaultValue: 6,
    description: tr('Tiempo que deja pasar el agente antes de comprobar si su acción ha funcionado.', 'Time the agent lets pass before checking whether its action has worked.')
  },
  {
    id: 'verificationTimeoutSeconds',
    group: tr('Verificación', 'Verification'),
    label: tr('Plazo máximo de verificación', 'Verification deadline'),
    unit: 's',
    minimum: 5,
    maximum: 60,
    step: 1,
    defaultValue: 25,
    description: tr('Si en este plazo un contenedor no ha arrancado, la acción se da por fallida.', 'If a container has not started within this time, the action is considered failed.')
  },
  {
    id: 'minimumImprovementPoints',
    group: tr('Verificación', 'Verification'),
    label: tr('Mejora mínima exigida', 'Minimum improvement required'),
    unit: 'puntos',
    minimum: 1,
    maximum: 30,
    step: 1,
    defaultValue: 5,
    description: tr('Puntos de cumplimiento que debe ganar una slice para dar la acción por buena; si otra pierde más, se revierte.', 'Compliance points a slice must gain for the action to count as good; if another loses more, it is rolled back.')
  },
  {
    id: 'mistakeProbabilityPercent',
    group: tr('Errores simulados', 'Simulated errors'),
    label: tr('Probabilidad de equivocarse', 'Probability of a mistake'),
    unit: '%',
    minimum: 0,
    maximum: 100,
    step: 5,
    defaultValue: 35,
    description: tr('Solo con "Agentes que se equivocan": probabilidad de elegir mal la slice que cede cuota.', 'Only with "Agents that make mistakes": probability of picking the wrong slice to give up share.')
  }
];

export const AGENT_PARAMETER_BY_ID = Object.fromEntries(AGENT_PARAMETERS.map((parameter) => [parameter.id, parameter]));

export function createDefaultAgentConfiguration() {
  return {
    enabledRuleIds: AGENT_RULES.map((rule) => rule.id),
    parameters: Object.fromEntries(AGENT_PARAMETERS.map((parameter) => [parameter.id, parameter.defaultValue]))
  };
}

export function describeGuardrails(configuration) {
  const parameters = configuration.parameters;
  return [
    tr('Catálogo cerrado de acciones', 'Closed catalogue of actions'),
    tr(`cuotas entre ${parameters.minimumSharePercent} % y ${parameters.maximumSharePercent} %`, `shares between ${parameters.minimumSharePercent} % and ${parameters.maximumSharePercent} %`),
    tr(`una acción cada 2 s y espera de ${parameters.ruleCooldownSeconds} s por regla`, `one action every 2 s and a ${parameters.ruleCooldownSeconds} s wait per rule`),
    tr(`verificación a los ${parameters.verificationDelaySeconds} s y reversión automática si otra slice pierde más de ${parameters.minimumImprovementPoints} puntos`, `verification after ${parameters.verificationDelaySeconds} s and automatic rollback if another slice loses more than ${parameters.minimumImprovementPoints} points`)
  ].join(' · ');
}
