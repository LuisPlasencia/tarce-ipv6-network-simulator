// Rules and tunable parameters of the simulated zero-touch agents. Every threshold the agents use lives here,
// so people can read how the agents are configured and change it
export const AGENT_RULES = [
  {
    id: 'edge-upf',
    agentId: 'orchestration',
    label: 'UPF de borde',
    description: 'Despliega un UPF en el router de borde cuando un acceso 5G pide anclar alguna slice en el borde.'
  },
  {
    id: 'activate-slicing',
    agentId: 'qos',
    label: 'Activar slicing',
    description: 'Si una slice incumple su SLA con cola única o solo DiffServ, activa la reserva de capacidad por slice.'
  },
  {
    id: 'flex-algo',
    agentId: 'trafficEngineering',
    label: 'Ruta de mínima latencia',
    description: 'Si una slice de baja latencia incumple y la propagación pesa mucho (o hay enlaces caídos), activa Flex-Algo 128.'
  },
  {
    id: 'rebalance',
    agentId: 'qos',
    label: 'Reequilibrar cuotas',
    description: 'Pasa cuota de una slice con holgura a la que pierde paquetes en su cuello de botella.'
  },
  {
    id: 'video-cache',
    agentId: 'orchestration',
    label: 'Caché de vídeo',
    description: 'Despliega una caché en el router de borde que más vídeo envía por un enlace congestionado.'
  },
  {
    id: 'iot-gateway',
    agentId: 'orchestration',
    label: 'Pasarela IoT',
    description: 'Despliega una pasarela que agrega la telemetría cuando un router recibe mucho IoT.'
  },
  {
    id: 'scale-in',
    agentId: 'orchestration',
    label: 'Retirar contenedores ociosos',
    description: 'Quita cachés y pasarelas que llevan un tiempo sin tráfico suficiente.'
  }
];

export const AGENT_PARAMETER_GROUPS = ['Cuándo actuar', 'Cuánto cambiar', 'Guardrails', 'Verificación', 'Errores simulados'];

export const AGENT_PARAMETERS = [
  {
    id: 'complianceThresholdPercent',
    group: 'Cuándo actuar',
    label: 'Umbral de cumplimiento del SLA',
    unit: '%',
    minimum: 50,
    maximum: 100,
    step: 1,
    defaultValue: 95,
    description: 'Una slice incumple cuando menos de este porcentaje de su tráfico cumple su SLA.'
  },
  {
    id: 'highUtilizationPercent',
    group: 'Cuándo actuar',
    label: 'Enlace congestionado desde',
    unit: '%',
    minimum: 50,
    maximum: 100,
    step: 5,
    defaultValue: 85,
    description: 'Utilización a partir de la cual el agente de orquestación busca descargar un enlace.'
  },
  {
    id: 'videoDominancePercent',
    group: 'Cuándo actuar',
    label: 'Vídeo que justifica una caché',
    unit: '% del enlace',
    minimum: 10,
    maximum: 100,
    step: 5,
    defaultValue: 50,
    description: 'Parte del tráfico del enlace congestionado que debe ser vídeo para pedir una caché.'
  },
  {
    id: 'iotGatewayThresholdMbps',
    group: 'Cuándo actuar',
    label: 'IoT que justifica una pasarela',
    unit: 'Mbps',
    minimum: 1,
    maximum: 100,
    step: 1,
    defaultValue: 5,
    description: 'Telemetría que debe entrar por un router para desplegar allí una pasarela IoT.'
  },
  {
    id: 'propagationShareForFlexAlgoPercent',
    group: 'Cuándo actuar',
    label: 'Peso de la propagación para Flex-Algo',
    unit: '% del objetivo',
    minimum: 10,
    maximum: 100,
    step: 5,
    defaultValue: 40,
    description: 'Si la propagación de la ruta IGP supera esta parte de la latencia objetivo, cambiar de ruta merece la pena.'
  },
  {
    id: 'shareStepPercent',
    group: 'Cuánto cambiar',
    label: 'Paso al mover cuota',
    unit: 'puntos',
    minimum: 1,
    maximum: 30,
    step: 1,
    defaultValue: 10,
    description: 'Cuántos puntos de cuota pasa de una slice a otra en cada reequilibrio.'
  },
  {
    id: 'scaleInIdleSeconds',
    group: 'Cuánto cambiar',
    label: 'Tiempo ocioso antes de retirar',
    unit: 's',
    minimum: 10,
    maximum: 120,
    step: 5,
    defaultValue: 30,
    description: 'Segundos sin tráfico suficiente para retirar una caché o una pasarela.'
  },
  {
    id: 'videoCacheMinimumDemandMbps',
    group: 'Cuánto cambiar',
    label: 'Vídeo mínimo para mantener una caché',
    unit: 'Mbps',
    minimum: 0,
    maximum: 500,
    step: 10,
    defaultValue: 50,
    description: 'Por debajo de este vídeo la caché cuenta como ociosa.'
  },
  {
    id: 'minimumSharePercent',
    group: 'Guardrails',
    label: 'Cuota mínima de una slice',
    unit: '%',
    minimum: 0,
    maximum: 50,
    step: 1,
    defaultValue: 5,
    description: 'El agente nunca deja una slice por debajo de esta cuota.'
  },
  {
    id: 'maximumSharePercent',
    group: 'Guardrails',
    label: 'Cuota máxima de una slice',
    unit: '%',
    minimum: 20,
    maximum: 100,
    step: 5,
    defaultValue: 70,
    description: 'El agente nunca da a una slice más de esta cuota.'
  },
  {
    id: 'ruleCooldownSeconds',
    group: 'Guardrails',
    label: 'Espera entre acciones de una regla',
    unit: 's',
    minimum: 2,
    maximum: 60,
    step: 1,
    defaultValue: 8,
    description: 'Evita que una regla actúe una y otra vez antes de ver el efecto de su acción anterior.'
  },
  {
    id: 'verificationDelaySeconds',
    group: 'Verificación',
    label: 'Espera antes de verificar',
    unit: 's',
    minimum: 2,
    maximum: 30,
    step: 1,
    defaultValue: 6,
    description: 'Tiempo que deja pasar el agente antes de comprobar si su acción ha funcionado.'
  },
  {
    id: 'verificationTimeoutSeconds',
    group: 'Verificación',
    label: 'Plazo máximo de verificación',
    unit: 's',
    minimum: 5,
    maximum: 60,
    step: 1,
    defaultValue: 25,
    description: 'Si en este plazo un contenedor no ha arrancado, la acción se da por fallida.'
  },
  {
    id: 'minimumImprovementPoints',
    group: 'Verificación',
    label: 'Mejora mínima exigida',
    unit: 'puntos',
    minimum: 1,
    maximum: 30,
    step: 1,
    defaultValue: 5,
    description: 'Puntos de cumplimiento que debe ganar una slice para dar la acción por buena; si otra pierde más, se revierte.'
  },
  {
    id: 'mistakeProbabilityPercent',
    group: 'Errores simulados',
    label: 'Probabilidad de equivocarse',
    unit: '%',
    minimum: 0,
    maximum: 100,
    step: 5,
    defaultValue: 35,
    description: 'Solo con "Agentes que se equivocan": probabilidad de elegir mal la slice que cede cuota.'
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
    'Catálogo cerrado de acciones',
    `cuotas entre ${parameters.minimumSharePercent} % y ${parameters.maximumSharePercent} %`,
    `una acción cada 2 s y espera de ${parameters.ruleCooldownSeconds} s por regla`,
    `verificación a los ${parameters.verificationDelaySeconds} s y reversión automática si otra slice pierde más de ${parameters.minimumImprovementPoints} puntos`
  ].join(' · ');
}
