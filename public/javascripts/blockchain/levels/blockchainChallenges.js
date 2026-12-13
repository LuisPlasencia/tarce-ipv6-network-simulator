import { tr } from '../../i18n/language.js';

const userTransactions = (ledger) => ledger.transactions.filter((trace) => trace.kind === 'user');

// Small tasks per level that tick themselves off. Each check reads the latest snapshot, the actions the student
// took on the page and a memory where a check can note when something happened
export const BLOCKCHAIN_CHALLENGES = {
  'chord-ring': [
    { id: 'lookup', text: tr('Busca una clave y sigue sus saltos en el anillo y en el grafo.', 'Look up a key and follow its hops on the ring and on the graph.'), isDone: ({ snapshot }) => snapshot.lookups.some((lookup) => lookup.completedAt !== null) },
    { id: 'long-lookup', text: tr('Encuentra una clave que necesite 3 saltos o más.', 'Find a key that needs 3 hops or more.'), isDone: ({ snapshot }) => snapshot.lookups.some((lookup) => lookup.hopCount >= 3) },
    { id: 'step', text: tr('Usa «Paso» para ver una búsqueda mensaje a mensaje.', 'Use “Step” to watch a lookup message by message.'), isDone: ({ actions }) => actions.has('step') && actions.has('lookup') },
    { id: 'freeze', text: tr('Congela el grafo y abre un mensaje en vuelo.', 'Freeze the graph and open a message in flight.'), isDone: ({ actions }) => actions.has('freeze-inspect') }
  ],
  'chord-churn': [
    { id: 'fail', text: tr('Haz fallar un peer sin avisar.', 'Make a peer fail without warning.'), isDone: ({ actions }) => actions.has('fail') },
    { id: 'repair', text: tr('Espera a que el anillo vuelva a ser consistente tras ese fallo.', 'Wait for the ring to be consistent again after that failure.'), isDone: ({ snapshot, memory }) => memory.failAt !== undefined && snapshot.time > memory.failAt + 1 && snapshot.ringHealth.isConsistent },
    { id: 'join', text: tr('Añade un peer y comprueba que su tabla de fingers queda completa.', 'Add a peer and check that its finger table ends up complete.'), isDone: ({ snapshot, memory }) => memory.joinAt !== undefined && snapshot.time > memory.joinAt + 1 && snapshot.ringHealth.isConsistent },
    { id: 'churn', text: tr('Activa el churn automático y mira el porcentaje de fingers correctos.', 'Turn on automatic churn and watch the share of correct fingers.'), isDone: ({ actions }) => actions.has('churn') }
  ],
  transactions: [
    { id: 'light-client', text: tr('Paga desde un cliente ligero y consigue un HTTP 202.', 'Pay from a light client and get an HTTP 202.'), isDone: ({ snapshot }) => userTransactions(snapshot.ledger).some((trace) => trace.clientTerminalId && trace.httpStatus === 202) },
    { id: 'el-ansary', text: tr('Difunde un pago con El-Ansary: todos lo reciben y sin duplicados.', 'Broadcast a payment with El-Ansary: everyone gets it, with no duplicates.'), isDone: ({ snapshot }) => userTransactions(snapshot.ledger).some((trace) => trace.duplicates === 0 && trace.reachedPeerIds.length >= snapshot.peers.filter((peer) => peer.isOnline).length) },
    { id: 'gossip', text: tr('Repite con gossip y observa los duplicados.', 'Repeat with gossip and look at the duplicates.'), isDone: ({ snapshot }) => userTransactions(snapshot.ledger).some((trace) => trace.duplicates > 0) },
    { id: 'tamper', text: tr('Altera una transacción firmada y consigue un 400.', 'Tamper with a signed transaction and get a 400.'), isDone: ({ snapshot }) => snapshot.ledger.transactions.some((trace) => trace.httpStatus === 400) },
    { id: 'double-spend', text: tr('Divide la red con un doble gasto.', 'Split the network with a double spend.'), isDone: ({ snapshot }) => snapshot.ledger.counters.conflicts > 0 }
  ],
  'proof-of-work': [
    { id: 'sealed', text: tr('Mira cómo ET3 sella un bloque con hashes reales.', 'Watch ET3 seal a block with real hashes.'), isDone: ({ snapshot }) => snapshot.ledger.mining.miners.some((miner) => miner.isObserved && miner.blocksFound > 0) },
    { id: 'merkle', text: tr('Abre un bloque en «Cadena» y mira la prueba de Merkle de una transacción.', 'Open a block in “Chain” and look at the Merkle proof of a transaction.'), isDone: ({ actions }) => actions.has('merkle-proof') },
    { id: 'confirmed', text: tr('Consigue que uno de tus pagos tenga 3 confirmaciones.', 'Get one of your payments to 3 confirmations.'), isDone: ({ snapshot }) => userTransactions(snapshot.ledger).some((trace) => trace.confirmations >= 3) },
    { id: 'retarget', text: tr('Cambia un hash rate y espera al reajuste de dificultad.', 'Change a hash rate and wait for the difficulty retarget.'), isDone: ({ snapshot, actions, memory }) => actions.has('hashrate') && memory.initialDifficulty !== undefined && Math.abs(snapshot.ledger.mining.difficulty.difficulty / memory.initialDifficulty - 1) > 0.1 }
  ],
  forks: [
    { id: 'latency', text: tr('Sube la latencia de los enlaces a x20 o más.', 'Raise the link latency to x20 or more.'), isDone: ({ snapshot }) => snapshot.latencyScale >= 20 },
    { id: 'stale', text: tr('Caza un bloque huérfano en la cadena.', 'Catch a stale block in the chain.'), isDone: ({ snapshot }) => snapshot.ledger.forks.staleBlocks > 0 },
    { id: 'reorg', text: tr('Observa una reorganización.', 'Observe a reorganization.'), isDone: ({ snapshot }) => snapshot.ledger.forks.reorgCount > 0 },
    { id: 'histogram', text: tr('Reúne 30 intervalos entre bloques para el histograma.', 'Collect 30 block intervals for the histogram.'), isDone: ({ snapshot }) => snapshot.ledger.forks.intervals.length >= 30 }
  ],
  attacks: [
    { id: 'double-spend-win', text: tr('Gana un doble gasto.', 'Win a double spend.'), isDone: ({ snapshot }) => snapshot.ledger.attack?.history.some((result) => result.outcome === 'success') },
    { id: 'double-spend-lose', text: tr('Pierde un doble gasto frente a más confirmaciones.', 'Lose a double spend against more confirmations.'), isDone: ({ snapshot }) => snapshot.ledger.attack?.history.some((result) => result.outcome === 'gave-up' || result.outcome === 'overtaken') },
    { id: 'selfish', text: tr('Mantén la minería egoísta durante 10 bloques.', 'Keep selfish mining on for 10 blocks.'), isDone: ({ snapshot }) => (snapshot.ledger.attack?.selfish?.totalBlocks || 0) >= 10 },
    { id: 'eclipse', text: tr('Eclipsa a una víctima hasta que se quede 3 bloques atrás.', 'Eclipse a victim until it falls 3 blocks behind.'), isDone: ({ snapshot }) => {
      const eclipse = snapshot.ledger.attack?.eclipse;
      const victimTip = eclipse && snapshot.ledger.peerTips.find((tip) => tip.peerId === eclipse.victimPeerId);
      return Boolean(victimTip && !eclipse.idFromPrefixOnly && snapshot.ledger.bestHeight - victimTip.height >= 3);
    } },
    { id: 'mitigation', text: tr('Frena el eclipse con la mitigación del /64.', 'Stop the eclipse with the /64 mitigation.'), isDone: ({ snapshot }) => Boolean(snapshot.ledger.attack?.eclipse?.idFromPrefixOnly && snapshot.ledger.attack.eclipse.refusedCount > 0) }
  ]
};
