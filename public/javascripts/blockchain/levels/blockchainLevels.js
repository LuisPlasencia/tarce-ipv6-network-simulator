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
  FORKS: 'forks',
  ATTACK: 'attack-view',
  MESSAGES: 'messages',
  METRICS: 'metrics'
};

const BASE_PEERS = ['ET1', 'ET2', 'ET3', 'ET5', 'ET6', 'ET8', 'ET9', 'ET11', 'ET12', 'ET14'];

const STANDARD_MINERS = [
  { peerId: 'ET3', hashrate: 1500, isObserved: true },
  { peerId: 'ET6', hashrate: 2000 },
  { peerId: 'ET11', hashrate: 1500 },
  { peerId: 'ET14', hashrate: 1000 }
];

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
  },
  {
    id: 'transactions',
    number: 3,
    title: tr('Transacciones y difusión', 'Transactions and broadcast'),
    settings: {
      seed: 37,
      initialPeerIds: BASE_PEERS,
      capabilities: { ledger: true },
      maintenancePeriodScale: 1,
      ledger: { broadcastMode: 'chord', transactionsPerMinute: 6, miners: [] }
    },
    sideTabs: [BLOCKCHAIN_TABS.WALLET, BLOCKCHAIN_TABS.SIMULATION, BLOCKCHAIN_TABS.PEERS],
    observatoryTabs: [OBSERVATORY_TABS.MEMPOOL, OBSERVATORY_TABS.MESSAGES, OBSERVATORY_TABS.RING, OBSERVATORY_TABS.PEER, OBSERVATORY_TABS.METRICS],
    features: ['lookup', 'membership', 'tx-generator', 'broadcast-mode', 'block-builder', 'ledger-view'],
    lesson: {
      summary: tr(
        'Cada terminal tiene una cartera BLKacademica. Un pago es una transacción firmada con ECDSA: los peers comprueban la firma y el nonce de la cuenta, la guardan en su mempool y la pasan por los fingers de Chord, así que todos la reciben una sola vez. Todavía no se mina: nada queda confirmado.',
        'Each terminal has a BLKacademica wallet. A payment is a transaction signed with ECDSA: peers check the signature and the account nonce, keep it in their mempool and pass it on over the Chord fingers, so each of them gets it exactly once. There is no mining yet: nothing is confirmed.'
      ),
      concepts: [
        tr('Modelo de cuentas: cada dirección tiene saldo y nonce. Una transacción {de, a, cantidad, comisión, nonce} es válida si la firma es correcta, el nonce es el de la cuenta y el saldo cubre cantidad + comisión. Bitcoin usa UTXO; Ethereum, cuentas.', 'Account model: each address has a balance and a nonce. A transaction {from, to, amount, fee, nonce} is valid if the signature is correct, the nonce is the account\'s and the balance covers amount + fee. Bitcoin uses UTXOs; Ethereum uses accounts.'),
        tr('La firma ECDSA sobre secp256k1 cubre el SHA-256 de todos los campos: cambiar la cantidad la rompe. La dirección sale de la clave pública, así que nadie puede gastar de una cuenta ajena.', 'The ECDSA signature over secp256k1 covers the SHA-256 of every field: changing the amount breaks it. The address comes from the public key, so nobody can spend from someone else\'s account.'),
        tr('El nonce ordena las transacciones de una cuenta e impide repetirlas: la misma transacción firmada no se puede aplicar dos veces.', 'The nonce orders an account\'s transactions and prevents replays: the same signed transaction cannot be applied twice.'),
        tr('Difusión El-Ansary: cada peer envía a los fingers de su arco y les delega el tramo hasta el siguiente finger: N−1 mensajes en O(log N) rondas. El gossip envía a 3 vecinos al azar: más mensajes y duplicados, pero no depende de que los fingers estén al día.', 'El-Ansary broadcast: each peer sends to the fingers in its arc and delegates the stretch up to the next finger: N−1 messages in O(log N) rounds. Gossip sends to 3 random neighbours: more messages and duplicates, but it does not depend on up-to-date fingers.'),
        tr('Un terminal que no es peer es un cliente ligero: envía POST /tx por HTTP/3 al peer más cercano, que responde 202, 400 (firma), 409 (doble gasto) o 422 (nonce o saldo).', 'A terminal that is not a peer is a light client: it sends POST /tx over HTTP/3 to the nearest peer, which answers 202, 400 (signature), 409 (double spend) or 422 (nonce or balance).'),
        tr('Doble gasto: dos transacciones con el mismo nonce. Cada peer se queda con la primera que ve, así que la red se divide hasta que un bloque decide (nivel 4).', 'Double spend: two transactions with the same nonce. Each peer keeps the first one it sees, so the network splits until a block decides (level 4).')
      ],
      steps: [
        tr('En «Cartera», paga 25 TRC de ET4 (cliente ligero) a ET7: sigue el POST HTTP/3 hasta el peer más cercano y después los mensajes TX por los fingers.', 'In “Wallet”, pay 25 TRC from ET4 (light client) to ET7: follow the HTTP/3 POST to the nearest peer and then the TX messages over the fingers.'),
        tr('En «Cuentas y mempool», mira la propagación: ¿cuántos mensajes TX y cuántos duplicados? Compáralo con N−1.', 'In “Accounts and mempool”, look at the propagation: how many TX messages and how many duplicates? Compare it with N−1.'),
        tr('Cambia la difusión a gossip y envía otra: compara mensajes, duplicados y p100.', 'Switch the broadcast to gossip and send another one: compare messages, duplicates and p100.'),
        tr('Marca «Alterar la cantidad después de firmar» y envía: el peer responde 400 porque la firma ya no coincide.', 'Tick “Alter the amount after signing” and send: the peer answers 400 because the signature no longer matches.'),
        tr('Pulsa «Doble gasto» y compara las mempools de dos peers alejados (púlsalos en el anillo).', 'Press “Double spend” and compare the mempools of two distant peers (tap them on the ring).'),
        tr('Haz fallar un peer y envía otra transacción enseguida: con fingers obsoletos, ¿llega a todos?', 'Make a peer fail and send another transaction straight away: with stale fingers, does it reach everyone?')
      ]
    }
  },
  {
    id: 'proof-of-work',
    number: 4,
    title: tr('Minería con prueba de trabajo', 'Proof-of-work mining'),
    settings: {
      seed: 41,
      initialPeerIds: BASE_PEERS,
      capabilities: { ledger: true },
      maintenancePeriodScale: 1,
      ledger: {
        broadcastMode: 'chord',
        transactionsPerMinute: 8,
        miners: STANDARD_MINERS
      }
    },
    sideTabs: [BLOCKCHAIN_TABS.MINING, BLOCKCHAIN_TABS.WALLET, BLOCKCHAIN_TABS.SIMULATION, BLOCKCHAIN_TABS.PEERS],
    observatoryTabs: [OBSERVATORY_TABS.MINING, OBSERVATORY_TABS.CHAIN, OBSERVATORY_TABS.MEMPOOL, OBSERVATORY_TABS.MESSAGES, OBSERVATORY_TABS.RING, OBSERVATORY_TABS.METRICS],
    features: ['lookup', 'membership', 'tx-generator', 'broadcast-mode', 'block-builder', 'ledger-view'],
    lesson: {
      summary: tr(
        'Cuatro peers minan. Un minero reúne transacciones de su mempool en un bloque y busca un nonce con el que el doble SHA-256 de la cabecera de 80 bytes quede por debajo del objetivo. Quien lo encuentra lo anuncia (INV → GETDATA → BLOCK); cada peer lo comprueba con un solo hash y adopta la cadena con más trabajo.',
        'Four peers mine. A miner gathers transactions from its mempool into a block and looks for a nonce that makes the double SHA-256 of the 80-byte header fall below the target. Whoever finds one announces it (INV → GETDATA → BLOCK); each peer checks it with a single hash and adopts the chain with the most work.'
      ),
      concepts: [
        tr('Cabecera de 80 bytes: versión, hash anterior, raíz de Merkle, marca de tiempo, bits y nonce. Cambiar una transacción antigua cambia su raíz de Merkle, su hash y el de todos los bloques siguientes.', '80-byte header: version, previous hash, Merkle root, timestamp, bits and nonce. Changing an old transaction changes its Merkle root, its hash and that of every following block.'),
        tr('Prueba de trabajo: hash ≤ objetivo = 2^256 / D. Cada intento acierta con probabilidad 1/D: una lotería sin memoria. El tiempo entre bloques es exponencial con media D / hash rate total.', 'Proof of work: hash ≤ target = 2^256 / D. Each attempt wins with probability 1/D: a lottery with no memory. The time between blocks is exponential with mean D / total hash rate.'),
        tr('La probabilidad de minar el siguiente bloque es la cuota de hash rate. ET3 hashea de verdad en tu navegador; los demás sortean cuándo aciertan y después buscan su nonce real, así que todos los bloques llevan una prueba válida.', 'The chance of mining the next block is the share of hash rate. ET3 really hashes in your browser; the others draw when they succeed and then search for their real nonce, so every block carries a valid proof.'),
        tr('El minero se paga con la coinbase: 50 TRC de recompensa más las comisiones. Por eso elige las transacciones con más comisión (máximo 8 por bloque).', 'The miner pays itself with the coinbase: a 50 TRC reward plus the fees. That is why it picks the transactions with the highest fees (at most 8 per block).'),
        tr('Reajuste de dificultad cada 10 bloques: si los últimos 10 tardaron menos de 100 s, el objetivo baja (más difícil), como mucho ×4.', 'Difficulty retarget every 10 blocks: if the last 10 took less than 100 s, the target goes down (harder), by at most ×4.'),
        tr('Confirmaciones: deshacer una transacción con k bloques encima obliga a rehacer el trabajo de esos k bloques. El doble gasto del nivel 3 lo resuelve el primer bloque que incluye una de las dos.', 'Confirmations: undoing a transaction with k blocks on top means redoing the work of those k blocks. The double spend from level 3 is settled by the first block that includes one of the two.')
      ],
      steps: [
        tr('En la pestaña «Minería» del observatorio, mira los intentos de ET3: los hashes son reales. ¿Cuántos bits a cero hacen falta?', 'In the observatory\'s “Mining” tab, watch ET3\'s attempts: the hashes are real. How many zero bits are needed?'),
        tr('Abre un bloque en «Cadena»: comprueba los 80 bytes, que el hash es ≤ objetivo y la prueba de Merkle de una transacción.', 'Open a block in “Chain”: check the 80 bytes, that the hash is ≤ target and the Merkle proof of a transaction.'),
        tr('Sube ET6 a 8000 H/s: los bloques llegan más rápido hasta el reajuste del siguiente múltiplo de 10.', 'Raise ET6 to 8000 H/s: blocks come faster until the retarget at the next multiple of 10.'),
        tr('Haz un doble gasto y mira cuál de las dos transacciones confirma el siguiente bloque: la otra desaparece de todas las mempools.', 'Make a double spend and see which of the two transactions the next block confirms: the other one disappears from every mempool.'),
        tr('Pon todos los mineros a 0: no hay bloques y las transacciones esperan en la mempool.', 'Set every miner to 0: there are no blocks and transactions wait in the mempool.')
      ]
    }
  },
  {
    id: 'forks',
    number: 5,
    title: tr('Forks, latencia y dificultad', 'Forks, latency and difficulty'),
    settings: {
      seed: 59,
      initialPeerIds: BASE_PEERS,
      capabilities: { ledger: true },
      maintenancePeriodScale: 1,
      latencyScale: 1,
      ledger: { broadcastMode: 'chord', transactionsPerMinute: 6, miners: STANDARD_MINERS }
    },
    sideTabs: [BLOCKCHAIN_TABS.SIMULATION, BLOCKCHAIN_TABS.MINING, BLOCKCHAIN_TABS.WALLET, BLOCKCHAIN_TABS.PEERS],
    observatoryTabs: [OBSERVATORY_TABS.FORKS, OBSERVATORY_TABS.CHAIN, OBSERVATORY_TABS.MINING, OBSERVATORY_TABS.MEMPOOL, OBSERVATORY_TABS.MESSAGES, OBSERVATORY_TABS.METRICS],
    features: ['lookup', 'membership', 'tx-generator', 'broadcast-mode', 'latency', 'block-builder', 'ledger-view'],
    lesson: {
      summary: tr(
        'Los bloques tardan en cruzar la red. Si otro minero encuentra un bloque antes de que le llegue el anterior, hay dos bloques a la misma altura: un fork. Cada peer se queda con el primero que ve y cambia si la otra rama acumula más trabajo; el bloque perdedor queda huérfano y sus transacciones vuelven a la mempool.',
        'Blocks take time to cross the network. If another miner finds a block before the previous one reaches it, there are two blocks at the same height: a fork. Each peer keeps the first one it sees and switches if the other branch accumulates more work; the losing block becomes stale and its transactions go back to the mempool.'
      ),
      concepts: [
        tr('Proporción de bloques huérfanos ≈ 1 − e^(−τ/T), con τ el retardo de propagación y T el tiempo entre bloques. Bitcoin: τ de segundos y T = 600 s, menos del 1 %. Aquí T = 10 s y τ ≈ 0,1 s.', 'Share of stale blocks ≈ 1 − e^(−τ/T), with τ the propagation delay and T the time between blocks. Bitcoin: τ of seconds and T = 600 s, under 1 %. Here T = 10 s and τ ≈ 0.1 s.'),
        tr('Regla de la cadena con más trabajo acumulado (no la que tiene más bloques, aunque coinciden si la dificultad no cambia). En un empate gana el primero que llegó.', 'Rule of the chain with the most accumulated work (not the one with most blocks, although they match while difficulty does not change). In a tie the first one to arrive wins.'),
        tr('Reorganización: los bloques de la rama abandonada se desconectan y sus transacciones vuelven a la mempool si la nueva cadena no las incluye. Esperar confirmaciones protege de esto.', 'Reorganization: the blocks of the abandoned branch are disconnected and their transactions return to the mempool if the new chain does not include them. Waiting for confirmations protects against this.'),
        tr('El tiempo entre bloques es exponencial: muchos intervalos cortos y algunos muy largos. Por eso hay forks aunque la media sea holgada.', 'The time between blocks is exponential: many short intervals and a few very long ones. That is why forks happen even when the average is comfortable.'),
        tr('El reajuste de dificultad absorbe los cambios de hash rate: tras 10 bloques el tiempo vuelve a rondar el objetivo.', 'Difficulty retargeting absorbs changes in hash rate: after 10 blocks the time is back around the target.'),
        tr('Con bloques más frecuentes hay más huérfanos: Ethereum, con 13 s, recompensaba los bloques tío (GHOST) para no castigar a los mineros lejanos.', 'With more frequent blocks there are more stale blocks: Ethereum, with 13 s, rewarded uncle blocks (GHOST) so as not to punish distant miners.')
      ],
      steps: [
        tr('Ponlo a x10 y mira «Forks»: proporción de huérfanos frente a la predicción con latencia x1.', 'Run it at x10 and look at “Forks”: share of stale blocks against the prediction with latency x1.'),
        tr('Sube la latencia de los enlaces a x20: τ pasa a rondar 1,5 s. Mira las ramas descartadas en «Cadena» y las reorganizaciones.', 'Raise the link latency to x20: τ rises to about 1.5 s. Look at the discarded branches in “Chain” and at the reorganizations.'),
        tr('Compara la proporción medida con 1 − e^(−τ/T).', 'Compare the measured share with 1 − e^(−τ/T).'),
        tr('Mira el histograma: ¿se parece a la curva exponencial?', 'Look at the histogram: does it resemble the exponential curve?'),
        tr('En «Minería» sube ET6 a 8000 H/s: los bloques se aceleran y, tras el reajuste, T vuelve cerca de 10 s.', 'In “Mining” raise ET6 to 8000 H/s: blocks speed up and, after the retarget, T comes back close to 10 s.')
      ]
    }
  },
  {
    id: 'attacks',
    number: 6,
    title: tr('Ataques al consenso', 'Attacks on consensus'),
    settings: {
      seed: 67,
      initialPeerIds: [...BASE_PEERS, 'ET16'],
      capabilities: { ledger: true },
      maintenancePeriodScale: 1,
      idFromPrefixOnly: false,
      ledger: {
        broadcastMode: 'chord',
        transactionsPerMinute: 4,
        miners: STANDARD_MINERS,
        attack: { attackerPeerId: 'ET16', attackerShare: 0.3, merchantPeerId: 'ET12', accompliceTerminalId: 'ET15', attackAmount: 400, referenceHashrate: 6000 }
      }
    },
    sideTabs: [BLOCKCHAIN_TABS.ATTACKS, BLOCKCHAIN_TABS.SIMULATION, BLOCKCHAIN_TABS.MINING, BLOCKCHAIN_TABS.WALLET, BLOCKCHAIN_TABS.PEERS],
    observatoryTabs: [OBSERVATORY_TABS.ATTACK, OBSERVATORY_TABS.CHAIN, OBSERVATORY_TABS.RING, OBSERVATORY_TABS.PEER, OBSERVATORY_TABS.FORKS, OBSERVATORY_TABS.MEMPOOL, OBSERVATORY_TABS.MESSAGES],
    features: ['lookup', 'tx-generator', 'attacks', 'block-builder', 'ledger-view'],
    lesson: {
      summary: tr(
        'ET16 es un atacante. Con suficiente hash rate puede reescribir la historia reciente (doble gasto del 51 %) o cobrar más de lo que le toca reteniendo bloques (minería egoísta). Sin minar, puede aislar a un peer rodeándolo de identidades Sybil en el anillo Chord (eclipse).',
        'ET16 is an attacker. With enough hash rate it can rewrite recent history (51 % double spend) or earn more than its share by withholding blocks (selfish mining). Without mining, it can isolate a peer by surrounding it with Sybil identities on the Chord ring (eclipse).'
      ),
      concepts: [
        tr('Doble gasto contra un comerciante: paga en público y mina en secreto una rama con una transacción en conflicto. Cuando el comerciante entrega tras z confirmaciones, si la rama secreta es más larga la publica y la reorganización borra el pago.', 'Double spend against a merchant: it pays in public and secretly mines a branch with a conflicting transaction. When the merchant delivers after z confirmations, if the secret branch is longer it publishes it and the reorganization erases the payment.'),
        tr('Nakamoto: con una cuota q < 50 %, la probabilidad de alcanzar desde z bloques atrás cae exponencialmente con z; con q ≥ 50 % siempre alcanza (el «ataque del 51 %»). Las confirmaciones son la defensa del comerciante.', 'Nakamoto: with a share q < 50 %, the chance of catching up from z blocks behind falls exponentially with z; with q ≥ 50 % it always catches up (the “51 % attack”). Confirmations are the merchant\'s defence.'),
        tr('Minería egoísta (Eyal y Sirer, 2014): retener los bloques encontrados y revelarlos cuando los honestos encuentran uno, para que su trabajo se pierda. Compensa por encima de ≈ 1/3 del hash rate, o de menos si gana los empates.', 'Selfish mining (Eyal and Sirer, 2014): withhold found blocks and reveal them when honest miners find one, so their work is wasted. It pays off above ≈ 1/3 of the hash rate, or less if it wins ties.'),
        tr('Eclipse: el atacante controla todas las conexiones de una víctima. En Chord los vecinos dependen del ID; si ID = H(IPv6 ‖ puerto), quien tiene un /64 (2^64 direcciones) puede fabricar IDs para rodear a cualquiera casi sin coste.', 'Eclipse: the attacker controls all of a victim\'s connections. In Chord neighbours depend on the ID; if ID = H(IPv6 ‖ port), whoever owns a /64 (2^64 addresses) can manufacture IDs to surround anyone at almost no cost.'),
        tr('Mitigación: sacar el ID del prefijo /64 (una posición por sitio) o de algo costoso. Las redes reales además limitan los peers por prefijo y eligen parte de sus vecinos al azar.', 'Mitigation: derive the ID from the /64 prefix (one position per site) or from something costly. Real networks also limit peers per prefix and pick some of their neighbours at random.'),
        tr('Bitcoin no usa Chord, pero también sufre eclipses (Heilman et al., 2015): el atacante llena las tablas de direcciones de la víctima.', 'Bitcoin does not use Chord, but it also suffers eclipses (Heilman et al., 2015): the attacker fills the victim\'s address tables.')
      ],
      steps: [
        tr('Con un 30 % de cuota, lanza un doble gasto con z = 1 y después con z = 4: compara los resultados con la tabla de la fórmula.', 'With a 30 % share, launch a double spend with z = 1 and then with z = 4: compare the outcomes with the formula\'s table.'),
        tr('Sube la cuota al 55 % y repite con z = 6: el atacante acaba alcanzando.', 'Raise the share to 55 % and repeat with z = 6: the attacker ends up catching up.'),
        tr('Pon un 40 % y activa la minería egoísta un rato a x10: compara su parte de bloques en la cadena con su 40 % de hash rate. Repite con un 20 %.', 'Set 40 % and turn on selfish mining for a while at x10: compare its share of blocks on the chain with its 40 % of hash rate. Repeat with 20 %.'),
        tr('Lanza un eclipse contra ET9: mira cómo aparecen los Sybils (en rojo) a su alrededor en el anillo y cómo se detiene su altura.', 'Launch an eclipse against ET9: watch the Sybils (in red) appear around it on the ring and its height stop.'),
        tr('Activa la mitigación (el nivel se reinicia) y lanza otra vez el eclipse: todos los Sybils caen en la misma posición y son rechazados.', 'Turn on the mitigation (the level restarts) and launch the eclipse again: all the Sybils land on the same position and are refused.')
      ]
    }
  }
];

export const BLOCKCHAIN_LEVEL_BY_ID = Object.fromEntries(BLOCKCHAIN_LEVELS.map((level) => [level.id, level]));

export function findBlockchainLevelByNumber(levelNumber) {
  return BLOCKCHAIN_LEVELS.find((level) => level.number === levelNumber) || null;
}
