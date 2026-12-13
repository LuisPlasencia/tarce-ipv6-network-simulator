import { tr } from '../../i18n/language.js';

export const BLOCKCHAIN_TOPOLOGY_NAME = 'red-p2p-academica';

// Side tabs and observatory tabs that each level may show
export const BLOCKCHAIN_TABS = {
  SIMULATION: 'simulation',
  PEERS: 'peers',
  WALLET: 'wallet',
  MINING: 'mining',
  ATTACKS: 'attacks'
};

export const OBSERVATORY_TABS = {
  RING: 'ring',
  PEER: 'peer',
  MEMPOOL: 'mempool',
  CHAIN: 'chain',
  MINING: 'mining-view',
  MESSAGES: 'messages',
  METRICS: 'metrics'
};

const BASE_PEERS = ['ET1', 'ET2', 'ET3', 'ET5', 'ET6', 'ET8', 'ET9', 'ET11', 'ET12', 'ET14'];

export const BLOCKCHAIN_LEVELS = [
  {
    id: 'chord-ring',
    number: 1,
    title: tr('Anillo Chord', 'Chord ring'),
    settings: { seed: 11, initialPeerIds: BASE_PEERS, capabilities: { ledger: false }, maintenancePeriodScale: 1 },
    sideTabs: [BLOCKCHAIN_TABS.SIMULATION, BLOCKCHAIN_TABS.PEERS],
    observatoryTabs: [OBSERVATORY_TABS.RING, OBSERVATORY_TABS.PEER, OBSERVATORY_TABS.MESSAGES, OBSERVATORY_TABS.METRICS],
    features: ['lookup'],
    lesson: {
      summary: tr(
        'Diez equipos terminales ejecutan RedP2PAcademica y forman un anillo Chord sobre la red IPv6. Cada peer tiene un identificador de 8 bits y sabe llegar a cualquier clave en pocos saltos del overlay, aunque cada salto cruza varios routers.',
        'Ten end terminals run RedP2PAcademica and form a Chord ring over the IPv6 network. Each peer has an 8-bit identifier and can reach any key in a few overlay hops, although each hop crosses several routers.'
      ),
      concepts: [
        tr('El identificador de un peer es ID = H(IPv6 ‖ puerto) mod 2^m. Aquí m = 8, así que el anillo tiene 256 posiciones (una red real usa 160 bits).', 'A peer\'s identifier is ID = H(IPv6 ‖ port) mod 2^m. Here m = 8, so the ring has 256 positions (a real network uses 160 bits).'),
        tr('Cada clave es responsabilidad de su sucesor: el primer peer con ID ≥ clave en el sentido de las agujas del reloj.', 'Each key belongs to its successor: the first peer with ID ≥ key going clockwise.'),
        tr('La tabla de fingers guarda finger[i] = sucesor(n + 2^(i−1)): saltos que se duplican, como una búsqueda binaria alrededor del anillo.', 'The finger table stores finger[i] = successor(n + 2^(i−1)): jumps that double, like a binary search around the ring.'),
        tr('find_successor salta al finger que más se acerca a la clave sin pasarla: O(log N) saltos del overlay.', 'find_successor jumps to the finger that gets closest to the key without passing it: O(log N) overlay hops.'),
        tr('Un salto del overlay es una ruta IPv6 completa: la latencia de la búsqueda es la suma de varias rutas, no la de la ruta directa.', 'An overlay hop is a whole IPv6 route: the latency of a lookup is the sum of several routes, not that of the direct route.')
      ],
      steps: [
        tr('Pulsa un peer en el anillo (o en el grafo) y mira su tabla de fingers en la pestaña «Peer».', 'Tap a peer on the ring (or in the graph) and look at its finger table on the “Peer” tab.'),
        tr('Busca la clave «bloque-42» desde ET1: sigue los saltos en el anillo y las rutas IPv6 en el grafo.', 'Look up the key “bloque-42” from ET1: follow the hops on the ring and the IPv6 routes in the graph.'),
        tr('Busca un número (por ejemplo 200) y comprueba que lo resuelve el primer peer con ID ≥ 200.', 'Look up a number (for example 200) and check that the first peer with ID ≥ 200 resolves it.'),
        tr('Compara en «Métricas» los saltos medios con ½·log₂N.', 'Compare the average hops with ½·log₂N in “Metrics”.')
      ]
    }
  },
  {
    id: 'chord-churn',
    number: 2,
    title: tr('Churn y estabilización', 'Churn and stabilization'),
    settings: { seed: 23, initialPeerIds: BASE_PEERS, capabilities: { ledger: false }, maintenancePeriodScale: 1 },
    sideTabs: [BLOCKCHAIN_TABS.SIMULATION, BLOCKCHAIN_TABS.PEERS],
    observatoryTabs: [OBSERVATORY_TABS.RING, OBSERVATORY_TABS.PEER, OBSERVATORY_TABS.MESSAGES, OBSERVATORY_TABS.METRICS],
    features: ['lookup', 'membership', 'churn'],
    lesson: {
      summary: tr(
        'Los peers entran y salen (churn). Nadie coordina el anillo: cada peer repara sus tablas con tareas periódicas y, en pocos segundos, el anillo vuelve a ser correcto.',
        'Peers come and go (churn). Nobody coordinates the ring: each peer repairs its tables with periodic tasks and, within a few seconds, the ring is correct again.'
      ),
      concepts: [
        tr('Unión: el nuevo peer pide a un nodo conocido (bootstrap) que busque su sucesor; el resto lo descubre la estabilización.', 'Join: the new peer asks a known node (bootstrap) to look up its successor; stabilization discovers the rest.'),
        tr('stabilize() pregunta al sucesor por su predecesor y le envía notify(); fix_fingers() rehace un finger cada vez; check_predecessor() comprueba que el predecesor vive.', 'stabilize() asks the successor for its predecessor and sends it notify(); fix_fingers() redoes one finger each time; check_predecessor() checks that the predecessor is alive.'),
        tr('Una salida ordenada avisa a los vecinos; un fallo no avisa: QUIC lo detecta cuando vencen sus temporizadores (unos RTT sin respuesta).', 'A graceful leave warns the neighbours; a failure does not: QUIC detects it when its timers expire (a few RTTs without an answer).'),
        tr('La lista de sucesores (r = 3) permite seguir funcionando aunque fallen varios peers seguidos.', 'The successor list (r = 3) keeps the ring working even if several consecutive peers fail.'),
        tr('Los fingers incorrectos solo hacen más lentas las búsquedas; los sucesores incorrectos las hacen fallar.', 'Wrong fingers only make lookups slower; wrong successors make them fail.')
      ],
      steps: [
        tr('En «Peers», une ET4: sigue la búsqueda de su sucesor y cómo los vecinos lo incorporan.', 'In “Peers”, join ET4: follow the lookup of its successor and how its neighbours take it in.'),
        tr('Haz fallar dos peers seguidos del anillo y mira en «Métricas» cuánto tarda en volver a ser consistente.', 'Make two consecutive peers on the ring fail and watch in “Metrics” how long it takes to be consistent again.'),
        tr('Activa «Mostrar mantenimiento» para ver stabilize, notify y los PING en el grafo.', 'Turn on “Show maintenance” to see stabilize, notify and the PINGs in the graph.'),
        tr('Activa el churn automático y busca claves mientras tanto: ¿cuántas resuelve el peer correcto?', 'Turn on automatic churn and look up keys meanwhile: how many does the right peer resolve?')
      ]
    }
  }
];

export const BLOCKCHAIN_LEVEL_BY_ID = Object.fromEntries(BLOCKCHAIN_LEVELS.map((level) => [level.id, level]));

export function findBlockchainLevelByNumber(levelNumber) {
  return BLOCKCHAIN_LEVELS.find((level) => level.number === levelNumber) || null;
}
