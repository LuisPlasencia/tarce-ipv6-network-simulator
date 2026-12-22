# Guía del programador

Documento de referencia para cualquier persona (o asistente de IA) que vaya a trabajar en el proyecto. Explica qué hace la aplicación, cómo está organizada, cómo fluyen los datos y qué convenciones hay que respetar.

---

## 1. Qué es la aplicación

**TARCE IPv6 Network Simulator**: trabajo de la asignatura **Tecnologías y Arquitecturas de Redes de Comunicación Emergentes (TARCE)**, EITE, ULPGC. Autor: Luis Plasencia Pulido.

Es una aplicación web docente para estudiar la **teoría de la Internet muerta** (*Dead Internet Theory*, DIT): la idea de que una parte creciente del tráfico y del contenido de Internet no la generan personas, sino bots, rastreadores y agentes de IA generativa. Se trabaja con la **versión débil y técnicamente defendible** de la teoría (cambio en la composición del tráfico), no con la versión conspirativa. La interfaz lo deja claro con avisos de metodología.

La aplicación tiene cuatro partes:

| Parte | Página | Qué hace |
|---|---|---|
| **Internet muerta** | `/simulate` | Emula una red IP sencilla con sus redes de acceso (FTTH, 5G, WiFi, LPWAN, centro de datos), pone en ella agentes de distintos tipos (humanos, bots, agentes GenIA, sensores IoT) y muestra gráficamente los paquetes, el reparto del tráfico y la proporción de contenido sintético. Incluye un **editor de red** para diseñar la topología. |
| **Internet real** | `/data` | Consulta datos públicos reales (Cloudflare Radar y Ericsson Mobility Report): reparto humano/bot, móvil/escritorio, tipos de contenido, multimedia y rastreadores de IA. Permite **calibrar los dos simuladores** con esas cifras. |
| **Red IPv6 y slicing** | `/slicing` | Red de operador IPv6 con accesos 5G (RAN, TN y CN configurables), FTTH, xDSL y WiFi. Muestra *network slicing* con tráfico que se cambia en tiempo real (vídeo, voz, IoT y JSON/texto), contenedores que los routers piden a la nube, agentes *zero-touch* simulados, el plano de control frente al de usuario, las cabeceras IPv6 de cada salto y una comparación SCTP/TCP/UDP. Tiene su propio editor de red. |
| **Blockchain PoW** | `/blockchain` | Los equipos terminales de una red de routers IPv6 ejecutan un anillo Chord (RedP2PAcademica) y, encima, una blockchain con prueba de trabajo y modelo de cuentas (BLKacademica). Seis niveles: anillo, churn, transacciones firmadas y difusión, minería, forks y ataques (51 %, minería egoísta, eclipse). Cada mensaje se puede abrir capa a capa. |

Producción: https://tarce-ipv6-network-simulator.onrender.com (Render). El servicio anterior, https://lab1tarce.onrender.com, se retira.
Repositorio: https://github.com/LuisPlasencia/tarce-ipv6-network-simulator (antes `render_app`; GitHub redirige el nombre antiguo).

La interfaz está en **inglés (por defecto) y español**: el selector EN/ES de la cabecera guarda la elección. Esta guía tiene una versión en inglés, `docs/programmerGuide.md`; si cambias una, cambia también la otra.

---

## 2. Tecnologías

| Capa | Tecnología | Notas |
|---|---|---|
| Servidor | Node.js + Express 4 | Generado con `express-generator` y ampliado. CommonJS (`require`). |
| Vistas | EJS | Plantillas renderizadas en servidor, con *partials* (`head`, `nav`, `footer`, `network`). |
| Cliente | JavaScript con módulos ES nativos | **Sin paso de compilación** (sin React, Vite ni webpack). Se cargan con `<script type="module">`. |
| Grafo de red | Cytoscape.js | Se sirve desde `node_modules` en `/vendor/cytoscape/` (import ESM). |
| Gráficos | Chart.js 4 | Se sirve desde `node_modules` en `/vendor/chart.js/` (script UMD, global `Chart`). |
| Animación de paquetes | Canvas 2D | Capa superpuesta al grafo de Cytoscape. |
| Criptografía | SHA-256, HMAC-SHA256 y secp256k1 propios (BigInt) | En `blockchain/crypto/`, sin dependencias; comprobados con el `crypto` de Node. |
| Simulación | Web Worker (módulo) | El motor corre en un hilo aparte para no bloquear la interfaz. |
| Datos reales | API de Cloudflare Radar | A través de un *proxy* en el servidor que guarda el token. |
| Idiomas | Inglés (por defecto) y español | Cookie `lang` que leen el servidor (`res.locals.tr`) y los módulos (`tr` de `i18n/language.js`). |
| Despliegue | Render | Ejecuta `npm install` y `npm start` en cada despliegue. |

Las librerías de cliente se sirven desde `node_modules` (y no desde un CDN) para que sus versiones queden fijadas en `package.json`.

---

## 3. Puesta en marcha

### Requisitos
- Node.js 18 o superior (el servidor usa `fetch` y `AbortSignal.timeout` nativos).
- Git.

### En local
```bash
git clone https://github.com/LuisPlasencia/tarce-ipv6-network-simulator.git
cd tarce-ipv6-network-simulator
npm install
npm start            # http://localhost:5000
```
El puerto por defecto es 5000 (`bin/www`) y se puede cambiar con la variable `PORT`.

### Variables de entorno

| Variable | Obligatoria | Uso |
|---|---|---|
| `CLOUDFLARE_API_TOKEN` | Solo para `/data` | Token de Cloudflare con la plantilla **"Read Cloudflare Radar data"**. Sin él, `/api/radar/overview` responde 503 y la página lo explica. |
| `PORT` | No | Puerto HTTP. Render lo define solo. |
| `RADAR_API_BASE_URL` | No | Sustituye la URL base de Radar. Solo para pruebas contra una API falsa. |

- **En Render**: Dashboard → servicio → *Environment* → *Add Environment Variable*.
- **En local**: archivo `.env` en la raíz del proyecto con líneas `CLAVE=valor`. Lo carga `services/environmentFile.js` al arrancar (sin dependencias externas). Las variables ya definidas en el entorno tienen prioridad. El `.gitignore` excluye `.env`: **nunca subas el token a git**.

### Despliegue
Un `git push` a `main` dispara el despliegue en Render si el *auto-deploy* está activado.

---

## 4. Arquitectura general

```
┌──────────────────────────── Navegador ────────────────────────────┐
│  pages/simulatePage.js ─┬─ topology/ (modelo, vista Cytoscape)    │
│                         ├─ editor/   (editor de red)              │
│                         ├─ visualization/ (paquetes, gráficos)    │
│                         ├─ ui/       (controles)                  │
│                         └─ simulation/simulationClient.js         │
│                                   │ postMessage                   │
│                         simulation/simulation.worker.js           │
│                           └─ SimulationEngine (agentes, red, DES) │
│                                                                   │
│  pages/ipv6LabPage.js ─┬─ ipv6Lab/topology, ui, visualization    │
│                        ├─ ipv6Lab/transport (SCTP/TCP/UDP)       │
│                        └─ ipv6Lab/engine/labClient.js            │
│                                  │ postMessage                    │
│                        ipv6Lab/engine/labWorker.js → LabEngine   │
│                                                                   │
│  pages/blockchainPage.js ─┬─ blockchain/ui, page, levels          │
│                           └─ blockchain/engine/blockchainClient   │
│                                  │ postMessage                    │
│                        blockchain/engine/blockchainWorker.js      │
│                          └─ BlockchainEngine + LedgerExtension    │
│                                                                   │
│  pages/dataPage.js ── realData/ + calibration/ + ipv6Lab/calib.   │
└───────────────┬───────────────────────────────────────────────────┘
                │ HTTP (HTML + JSON)
┌───────────────┴──────────── Servidor Express ─────────────────────┐
│ routes/index.js  → vistas EJS (/, /simulate, /slicing, /data,     │
│                    /blockchain, /documentation, /about)           │
│ routes/api.js    → /api/topologies, /api/ipv6-topologies,         │
│                    /api/blockchain-topologies,                    │
│                    /api/reference/mobile-traffic                  │
│ routes/radar.js  → /api/radar/overview  ── services/radarOverview │
│                                              └─ radarClient ──────┼──► Cloudflare Radar
└───────────────────────────────────────────────────────────────────┘
```

### Patrón de diseño
- **Servidor: estructura tipo MVC de Express.**
  - `routes/` hace de controlador: valida la entrada y elige la respuesta.
  - `services/` contiene la lógica y el acceso a datos (ficheros JSON y API externas).
  - `views/` contiene las vistas EJS.
- **Cliente: capas separadas por responsabilidad**, en un estilo cercano a MVP (Modelo-Vista-Presentador):
  - **Modelo**, sin DOM: `topology/topologyModel.js`, `topology/topologyDocument.js`, `simulation/*`, `agents/*`, `calibration/calibrationProfile.js`.
  - **Vista**, solo pinta: `topology/topologyView.js`, `visualization/*`, `realData/overviewDashboard.js`, `editor/propertiesPanel.js`, `editor/validationPanel.js`.
  - **Presentador/controlador**, traduce eventos en cambios del modelo: `editor/topologyEditorController.js`, `editor/topologyEditor.js`, `ui/simulationControls.js`.
  - **Composición**: `pages/*Page.js` crea las piezas y las conecta. Es el único sitio que conoce todos los módulos de una página.
- **Simulación: eventos discretos (DES).** Una cola de prioridad ordena los eventos por tiempo simulado. Es determinista con la misma semilla.

### Principios que se han seguido
1. **Responsabilidades separadas**: cada archivo hace una cosa. No se concentra una funcionalidad entera en una clase.
2. **El motor de simulación no toca el DOM.** Así puede ejecutarse en el Worker y probarse con Node sin navegador.
3. **Honestidad científica**: el simulador demuestra un mecanismo, no la prevalencia real. Todo dato real va con su fuente, su unidad (peticiones o bytes) y sus limitaciones.
4. **Reproducibilidad**: semilla + topología + población + perfil de tráfico se pueden exportar en JSON.

---

## 5. Estructura de carpetas y archivos

```
tarce-ipv6-network-simulator/
├── app.js                        Configuración de Express: middlewares, estáticos, routers, carga de .env
├── bin/www                       Arranque del servidor HTTP (puerto)
├── package.json / package-lock.json
├── docs/
│   ├── guiaDeProgramador.md      Este documento
│   └── programmerGuide.md        El mismo documento en inglés
├── README.md                     Presentación del proyecto en inglés
├── data/
│   ├── topologies/               Topologías de ejemplo (JSON) que sirve /api/topologies
│   │   ├── default.json          Red de ejemplo: 3 routers, FTTH, 5G, LPWAN, centro de datos, 4 servidores
│   │   └── campus-wifi.json      Campus con WiFi y granja de bots
│   ├── ipv6Topologies/           Redes de ejemplo del laboratorio IPv6 (/api/ipv6-topologies)
│   │   ├── nivel-*.json          Redes de los niveles 1 a 5
│   │   ├── operador-multiacceso.json  Seis routers, nube, 5G, FTTH, xDSL, WiFi y una CDN (nivel 6)
│   │   ├── industria-5g-urllc.json    Fábrica 5G con URLLC y ciudad eMBB (muestra Flex-Algo)
│   │   └── cuello-de-botella.json     Tres accesos que comparten un enlace de 500 Mbps (muestra el slicing)
│   ├── blockchainTopologies/
│   │   └── red-p2p-academica.json  5 routers y 16 terminales, cada uno con su /64 (/api/blockchain-topologies)
│   ├── reference/
│   │   └── mobile-traffic.json   Indicadores de Ericsson Mobility Report (con fuente y fecha)
│   └── translations/
│       └── en.json               Textos en inglés de los datos de ejemplo (texto en español → texto en inglés)
├── routes/
│   ├── index.js                  Páginas: /, /simulate, /slicing, /blockchain, /data, /documentation (o /documentacion), /about
│   ├── api.js                    /api/topologies[/:name], /api/ipv6-topologies[/:name], /api/blockchain-topologies[/:name], /api/reference/mobile-traffic
│   └── radar.js                  /api/radar/overview (proxy de Cloudflare Radar)
├── services/
│   ├── environmentFile.js        Carga de .env sin dependencias
│   ├── i18n/                     Idioma: languageSettings (idiomas, cookie, tr), languageMiddleware
│   │                             (req.language, req.tr y las variables language/tr de las vistas) y
│   │                             dataLocalizer (traduce los JSON de ejemplo con data/translations)
│   ├── topologyRepository.js     createTopologyRepository(carpeta): lista y carga JSON de data/<carpeta>
│   ├── referenceRepository.js    Lee data/reference
│   ├── radarClient.js            Llamadas HTTP a Radar con token, timeout y reintento en minúsculas
│   ├── radarOverview.js          Consultas que necesita /data y normalización de respuestas
│   └── responseCache.js          Caché en memoria con caducidad (30 min para Radar)
├── views/
│   ├── index.ejs                 Portada
│   ├── simulate.ejs              Simulador de Internet muerta + editor de red
│   ├── slicing.ejs               Laboratorio IPv6 y slicing (escenario, pestañas laterales y observatorio)
│   ├── blockchain.ejs            Blockchain PoW sobre Chord (grafo, anillo, pestañas laterales y observatorio)
│   ├── data.ejs                  Internet real
│   ├── documentation.ejs         Documentación: visor de la memoria y de la guía de conceptos
│   ├── about.ejs, error.ejs
│   └── partials/                 head, nav (casilla «Mostrar ayuda» y selector EN/ES), footer, network (SVG de la portada)
└── public/
    ├── favicon.svg, favicon.ico, apple-touch-icon.png  Icono del sitio (red de routers con un paquete)
    ├── stylesheets/style.css     Todos los estilos (variables CSS en :root)
    ├── docs/                     Memoria y guía de conceptos en PDF y Word, en español (Memoria_TARCE,
    │                             Conceptos_TARCE) y en inglés (Report_TARCE, Concepts_TARCE)
    ├── images/
    └── javascripts/
        ├── pages/                Punto de entrada de cada página (composición)
        │   ├── simulatePage.js
        │   ├── ipv6LabPage.js
        │   ├── dataPage.js
        │   └── documentationPage.js  Cambia el documento del visor (?doc=report|concepts; acepta memoria|conceptos)
        ├── i18n/                 Idioma en el navegador
        │   ├── language.js           LANGUAGE (de <html lang> o, en un Worker, de ?lang=), tr(es, en), localeTag,
        │   │                         DECIMAL_SEPARATOR y withLanguageQuery para crear Workers
        │   └── languageSwitcher.js   Botones EN/ES: guarda la cookie lang y recarga
        ├── documentation/
        │   └── documentCatalog.js    Título y archivos PDF/Word de cada documento según el idioma
        ├── help/                 Modo «Mostrar ayuda», común a todas las páginas
        │   ├── helpGlossary.js       Términos y siglas: grafías, nombre completo, explicación y capítulo de la guía
        │   ├── termMatcher.js        Busca los términos en un texto (palabra completa, la grafía más larga primero)
        │   ├── termAnnotator.js      Subraya los términos de <main> y vigila con MutationObserver el texto nuevo
        │   ├── helpTooltip.js        Tarjeta flotante con la explicación y el enlace a la guía en PDF
        │   ├── helpMode.js           Punto de entrada (lo carga nav.ejs): casilla, eventos y API showHelp/hideHelp
        │   ├── helpPreference.js     Guarda la elección del usuario en localStorage (tarce.showHelp); activada por defecto
        │   ├── conceptGuide.js       URL de la guía y página donde empieza cada capítulo
        │   ├── topologyNodeHelp.js   Explicación al pasar por un nodo del grafo
        │   └── deadInternetElementHelp.js  Textos de los nodos de Internet muerta
        ├── shared/               Constantes y utilidades comunes a cliente y Worker
        │   ├── trafficClasses.js     Clases de emisor (id, etiqueta, color, humano o no, población por defecto)
        │   ├── contentCategories.js  Categorías de contenido (web, red social, vídeo, telemetría)
        │   ├── trafficProfile.js     Perfil de vídeo por grupo (humano/bot) y normalización
        │   ├── simulationLimits.js   Límites comunes (máx. agentes por clase)
        │   └── seededRandom.js       Generador pseudoaleatorio con semilla (Mulberry32)
        ├── topology/             Modelo, validación y vista de la red
        │   ├── topologyModel.js      Modelo de solo lectura para el motor (nodos, enlaces, vecinos)
        │   ├── topologyDocument.js   Copia editable con eventos de cambio (la usa el editor)
        │   ├── topologySchema.js     Comprobación estructural al importar
        │   ├── topologyValidator.js  Validación semántica (IP, subredes, conectividad, capacidad, servicios)
        │   ├── validationReport.js   Errores y avisos de una validación (común a los dos simuladores)
        │   ├── graphConnectivity.js  Nodos inalcanzables (común)
        │   ├── deadInternetTopologyProfile.js  Normalización y valores por defecto de Internet muerta
        │   ├── deadInternetPresentation.js     Estilos y etiquetas de nodos de Internet muerta
        │   ├── routing.js            Dijkstra con peso, enlaces usables y nodos de tránsito configurables
        │   ├── ipAddressing.js       Utilidades IPv4/CIDR y asignación de direcciones
        │   ├── addressPlanner.js     Propone IP/subred libres para nodos nuevos
        │   ├── networkCatalog.js     Tecnologías de acceso, servicios, tipos de nodo y valores por defecto
        │   ├── topologyRepository.js Fetch de topologías desde la API
        │   ├── experimentFile.js     Exportar/importar experimentos (JSON)
        │   └── topologyView.js       Vista Cytoscape genérica: recibe una "presentación" (estilos, etiquetas, elementos extra)
        ├── simulation/           Motor de simulación (se ejecuta en el Worker)
        │   ├── simulationEngine.js   Orquesta agentes, red, eventos y métricas
        │   ├── eventQueue.js         Montículo binario por tiempo (desempate estable)
        │   ├── messageCatalog.js     Tipos de mensaje y tamaños en bytes
        │   ├── serverResponder.js    Qué responde cada servidor a cada mensaje
        │   ├── contentPlatform.js    Feed de la red social y estadísticas de contenido sintético
        │   ├── metricsCollector.js   Ventanas de métricas de 1 s
        │   ├── simulation.worker.js  Bucle del Worker y protocolo de mensajes
        │   └── simulationClient.js   Envoltorio del Worker para la página
        ├── agents/               Comportamiento de cada tipo de agente
        │   ├── agent.js              Clase base (contrato)
        │   ├── humanAgent.js         Sesiones e inactividad, navegación, publicaciones y vídeo
        │   ├── botAgent.js           Rastreador clásico, peticiones regulares
        │   ├── genAiAgent.js         Publica y responde contenido sintético
        │   ├── sensorAgent.js        Telemetría periódica
        │   ├── contentActions.js     Acción compartida: publicar o responder
        │   └── agentFactory.js       Crea la población y asigna IP por red de acceso
        ├── visualization/        Pintado de resultados
        │   ├── packetRenderer.js     Paquetes animados en canvas sobre el grafo
        │   ├── trafficShareChart.js  Gráfico apilado por emisor o por contenido
        │   ├── statsPanel.js         Tarjetas de métricas (promedio de los últimos 10 s)
        │   └── trafficLegend.js      Leyenda de colores
        ├── editor/               Editor de topología
        │   ├── topologyEditor.js         Coordina las piezas del editor (recibe un "perfil de editor")
        │   ├── deadInternetEditorProfile.js   Campos, validación y ejemplos de Internet muerta
        │   ├── deadInternetPropertyFields.js  Formularios de nodos y enlaces de Internet muerta
        │   ├── topologyEditorController.js  Herramientas, selección, clics → cambios en el documento
        │   ├── editorTools.js            Identificadores de herramientas
        │   ├── editorToolbar.js          Botones, ejemplos, importar/exportar, aplicar
        │   ├── propertiesPanel.js        Formulario del elemento seleccionado
        │   ├── validationPanel.js        Lista de errores y avisos
        │   └── formFields.js             Generadores de campos de formulario
        ├── ui/                   Controles genéricos de página
        │   ├── simulationControls.js  Reproducir, velocidad, semilla, población, perfil de tráfico
        │   ├── modeTabs.js            Pestañas Simulación / Editor de red
        │   └── statusMessage.js       Mensajes de estado (error o información)
        ├── realData/             Página Internet real
        │   ├── realDataRepository.js  Fetch de /api/radar/overview y /api/reference/*
        │   ├── overviewDashboard.js   Pinta cada sección de Radar (cada una falla por separado)
        │   ├── shareBarChart.js       Barras horizontales de porcentajes
        │   ├── mobileReferencePanel.js Tarjetas de Ericsson con enlace a la fuente
        │   └── radarLabels.js         Países, periodos y traducción de categorías
        └── calibration/          De datos reales a parámetros del simulador
            ├── calibrationProfile.js  Cálculo de población y perfil de vídeo
            ├── calibrationPreview.js  Resumen legible del perfil calculado
            └── calibrationStore.js    Paso del perfil entre páginas (localStorage); createCalibrationStore(clave, página)

public/javascripts/ipv6Lab/       Laboratorio IPv6 y slicing
├── levels/labLevels.js           Los seis niveles: red, capacidades del motor, pestañas, opciones y lección
├── help/                         Ayuda del laboratorio: textos de nodos y contenedores (labElementHelp) y
│                                 explicación del contenedor bajo el puntero (containerHelpHover)
├── page/                         Piezas de la página: sesión (labSession), escenario (labStage), niveles
│                                 (levelNavigator, levelVisibility, levelSettings, levelUrl), seguir un paquete
│                                 (packetFollower), pestañas laterales (slicesTab, containersTab, sliceInsightController)
│                                 y recorridos guiados de los niveles 4 a 6 (guidedJourney)
├── catalog/                      Datos de referencia, sin lógica
│   ├── sliceCatalog.js           Slices URLLC, eMBB, mMTC y best effort: SST/SD, 5QI, DSCP, SLA, cuota
│   ├── slicePlan.js              Plan de slices editable (lista ordenada por prioridad y tráfico → slice)
│   ├── slicePlanValidator.js     Validación del plan (SST, SD, 5QI, DSCP, SLA, duplicados)
│   ├── dscpCodepoints.js         Nombres de los DSCP
│   ├── agentConfiguration.js     Reglas y parámetros configurables de los agentes
│   ├── orchestrationRuleCatalog.js  Métricas, comparadores y acciones de las reglas del nivel 5
│   ├── trafficTypes.js           Vídeo, voz, IoT y mensajería: slice, protocolo, tamaño, dirección
│   ├── accessTechnologies.js     5G, FTTH, xDSL y WiFi: capacidad, latencia, aislamiento, marcado L2
│   ├── microserviceCatalog.js    Imágenes que piden los routers y pods fijos de la nube
│   ├── protocolCatalog.js        Protocolos del plano de control, GTP-U y roles
│   └── labSettings.js            Modos de aislamiento y ajustes por defecto
├── addressing/                   Direcciones IPv6 (RFC 5952), prefijos, flow label y propuestas para nodos nuevos
├── topology/                     Perfil de topología, validador, campos del editor, presentación y perfil de editor
├── engine/                       Motor (sin DOM, se ejecuta en el Worker)
│   ├── labEngine.js              Orquesta pasos fluidos, instantáneas, agentes y telemetría
│   ├── labNetworkModel.js        Nodos, enlaces y estado de los enlaces
│   ├── pathPlanner.js            Rutas IGP (coste por ancho de banda) y Flex-Algo 128 (latencia)
│   ├── queueModel.js             Colas por slice: FIFO, prioridad estricta y reserva con préstamo
│   ├── sliceReservation.js       Capacidad garantizada de cada slice según su cuota
│   ├── sliceOccupancy.js         Reservado, cursado, prestado y perdido por slice en cada recurso
│   ├── accessSegmentModel.js     Tramo de acceso: PRB 5G, contención WiFi, UPF en borde o núcleo
│   ├── trafficModel.js           Flujos, carga por enlace, latencia, pérdida y cumplimiento de SLA
│   ├── controlPlane.js           Mensajes OpenFlow, NGAP/SCTP, PFCP, Kubernetes y gNMI con sus bytes
│   ├── cloudCluster.js           Ciclo de vida de los pods en los routers y en la nube
│   ├── zeroTouchAgents.js        Reglas observar → razonar → actuar → verificar con guardrails
│   ├── orchestrationRuleEngine.js  Reglas «si métrica supera umbral durante X s, entonces acción» (nivel 5)
│   ├── tracerSampler.js          Paquetes trazadores que se animan
│   ├── journeyStages.js          Etapas de los dos recorridos guiados (despliegue y decisión de un agente)
│   ├── deploymentFollower.js / agentCycleFollower.js  En qué etapa va lo que se sigue y cuál es la siguiente
│   ├── guidedAdvancer.js         «Siguiente etapa»: reproduce hasta la etapa pedida y se detiene
│   ├── deploymentImpact.js       La métrica que cambia cada imagen en su router
│   ├── labWorker.js / labClient.js  Worker y su envoltorio para la página
├── inspection/                   Vistas de solo lectura sobre la instantánea
│   ├── headerStackBuilder.js     Cabeceras de un paquete en cada salto
│   ├── hopProcessing.js          Qué hace con el paquete el router que lo recibe
│   ├── routerConfiguration.js    Política escrita a mano (tipo MQC) o tablas OpenFlow de un router
│   ├── resourceOccupancyView.js  Reparto de un enlace o acceso entre slices; enlace más cargado
│   └── packetDescription.js      Descripción de un paquete animado (usuario o control)
├── visualization/                Contenedores e imágenes en viaje (containerOverlay), carriles por slice
│                                 (sliceLaneOverlay), halo de la decisión de un agente (agentFocusOverlay),
│                                 colores de enlaces y leyenda
├── ui/                           Controles, tráfico, panel 5G, slices, nube, agentes, control/usuario, disector,
│                                 franja de slices (sliceStrip), ocupación (resourceOccupancyPanel),
│                                 inspector de paquetes (packetInspector), pantalla completa, miniatura y congelar
│                                 (stageViewModes), formatos comunes (labFormat) y piezas del recorrido guiado:
│                                 franja de etapas (stageStripView) y sus textos (deploymentJourneyText,
│                                 agentJourneyText), antes/ahora (impactCard), interior del router
│                                 (routerInsideView), qué desplegar (deploymentLauncher), decisiones
│                                 anteriores (decisionHistory) y narrador (labNarrator)
├── sctp/                         Nivel 3: asociación SCTP por ticks (emisor, receptor, caminos, campos de los
│                                 chunks), su reloj en la página (sctpLabController) y sus paneles
├── orchestration/                Lector de YAML reducido y manifiestos Deployment ↔ despliegues declarados
├── transport/                    Comparación SCTP/TCP/QUIC/UDP por rondas (independiente del motor fluido)
└── calibration/                  Perfil de calibración desde /data, vista previa y almacenamiento

public/javascripts/blockchain/    Blockchain PoW sobre una red P2P Chord (/blockchain)
├── crypto/                       Criptografía propia, sin dependencias: sha256 (con el midstate de los
│                                 mineros), hmacSha256, secp256k1 (ECDSA con RFC 6979 y S baja) y merkleTree
├── chord/                        RedP2PAcademica: identificadores (ID = H(IPv6 ‖ puerto) mod 2^8, o solo el /64),
│                                 ChordNode (join, find_successor, stabilize, notify, fix_fingers, leave),
│                                 ringInspector (anillo ideal y salud) y overlayNeighbours (fingers, vecinos
│                                 y plan de difusión El-Ansary)
├── ledger/                       BLKacademica, sin DOM: parámetros, carteras, transacciones firmadas, estado de
│                                 cuentas (saldo + nonce), cabecera de 80 bytes, objetivo compacto, reajuste,
│                                 blockFactory (plantilla, búsqueda del nonce), blockStore (validación común a
│                                 todos los peers), peerChainView (lo que sabe un peer, punta por más trabajo,
│                                 reorganizaciones) y mempool
├── network/                      Catálogo y tamaños de mensajes, transporte IPv6 entre terminales (ipTransport,
│                                 hostAwareTransport para varios peers en un equipo), sesiones QUIC,
│                                 pila de cabeceras de un mensaje y presentación del grafo
├── engine/                       Motor (sin DOM, corre en el Worker)
│   ├── blockchainEngine.js       Planificador, red de peers, churn y extensiones; construye la instantánea
│   ├── peerNetwork.js            Peers en los terminales, handshake QUIC, detección de fallos, registro
│   ├── ledgerExtension.js        Conecta el libro mayor (desde el nivel 3): carteras, relés, mineros, ataques
│   ├── transactionRelay.js       Difusión de TX: El-Ansary por los fingers o gossip a 3 vecinos
│   ├── blockRelay.js             INV → GETDATA → BLOCK, bloques huérfanos y petición del padre
│   ├── lightClientGateway.js     POST /tx por HTTP/3 desde terminales que no son peers
│   ├── walletService.js          Nonce, firma, alteración y doble gasto de los pagos del usuario
│   ├── miningController.js       PoW híbrida: sorteo exponencial y búsqueda real del nonce
│   ├── observedMiner.js          El minero que hashea de verdad entre eventos (vista en directo)
│   ├── attackerMiner.js, attackStrategies.js  Rama privada y estrategias honesta / egoísta / doble gasto
│   ├── eclipseAttack.js          Fabricación de IDs dentro de un /64 y peers Sybil alrededor de una víctima
│   ├── attackCoordinator.js, attackTheory.js  Nivel 6 y las fórmulas de Nakamoto y de Eyal–Sirer
│   ├── propagationTracker.js, ledgerSnapshot.js  Métricas de propagación y parte de libro mayor de la instantánea
│   ├── paymentStages.js          Las siete etapas de un pago y hasta cuál ha llegado
│   ├── paymentFollower.js        Sigue el último pago: a qué etapa pertenece cada mensaje y cuál toca contar
│   ├── stageAdvancer.js          «Siguiente etapa»: cámara lenta en los mensajes, rápida al minar, y se detiene
│   ├── departureWatcher.js       Quién nota primero que un peer se ha ido y cuándo nadie lo recuerda ya
│   ├── messageFilter.js / activityReader.js  Filtro (todos, mi pago, un nodo) y lectura etiquetada de lo ocurrido
│   └── blockchainWorker.js / blockchainClient.js  Worker y su envoltorio para la página
├── levels/blockchainLevels.js    Los seis niveles: ajustes, pestañas, funciones y lección
├── levels/blockchainChallenges.js  Retos de cada nivel, comprobados con la instantánea y las acciones del usuario
├── help/blockchainElementHelp.js Ayuda de los nodos del grafo
├── page/                         Escenario (grafo + paquetes), controles del escenario (vistas, congelar, pantalla
│                                 completa, miniatura flotante), descripción de un paquete congelado, papel de cada
│                                 terminal (nodeRoles), qué cambió entre instantáneas (ledgerActivityTracker), cambios
│                                 de saldo que suben desde los nodos (moneyFlightLayer), bloque que viaja a la
│                                 cadena (blockFlight), filtro de mensajes (messageFilterBar) y ?nivel=
└── ui/                           Anillo, peers, búsquedas, mensajes, métricas, cartera, minería, mempool, cadena,
                                  detalle de bloque con prueba de Merkle, forks con histograma y ataques, narrador,
                                  constructor de bloques (mempool → bloque candidato), franja de la cadena, viaje del
                                  pago, tablero de ganancias, un color por minero (minerPalette) y panel de retos
```

---

## 6. Funcionalidades

### 6.1 Internet muerta (`/simulate`, pestaña "Simulación")

- **Red**: nodos `router`, `access` (red de acceso con subred y tecnología) y `server` (servicio `web`, `social`, `video` o `iot`). Los enlaces tienen latencia (ms), ancho de banda (Mbps) y tasa de pérdida (0–1).
- **Agentes** (cada uno vive en una red de acceso que aloja su clase y recibe una IP de su subred):

| Clase (`id`) | Comportamiento | Peticiones/s esperadas |
|---|---|---|
| `human-mobile`, `human-desktop` | Alterna sesiones (media 25 s) e inactividad (media 35 s). En sesión actúa cada ~3 s: 15 % publica (la mitad responde a algo reciente) y el resto pide contenido (vídeo con la probabilidad del perfil; si no, web o red social). | ≈ 0,139 |
| `bot` | Cada 1–2 s pide contenido (70 % web, 30 % red social, o vídeo según el perfil). Nunca publica. | ≈ 0,667 |
| `genai` | Cada ~2,5 s: 30 % lee el feed y 70 % publica (el 70 % de las veces responde a algo reciente, sea humano o no). | 0,4 |
| `sensor` | Telemetría de 200 B cada 5 s ± 0,2 s a la Plataforma IoT. | 0,2 |

- **Red y tiempos**: enrutamiento estático por Dijkstra (peso = latencia). El retardo por salto es latencia + tamaño/ancho de banda. La pérdida se sortea por enlace al enviar. **No se modelan colas ni TCP**: es un modelo abstracto de nivel 3.
- **Servidores**: responden a `content-request` con 60 KB (web), 90 KB (red social) o 1,5 MB (vídeo, un fragmento de ~4 s a 3 Mbps). Las respuestas se atribuyen a la clase del agente que las pidió. Los `post` a la red social se guardan en `ContentPlatform`.
- **Métricas** (ventanas de 1 s simulado): bytes y mensajes por clase, por categoría de contenido, bytes por categoría × clase, bytes por enlace y pérdidas.
- **Contenido sintético**: % de publicaciones no humanas, respuestas bot→bot y la cadena más larga sin intervención humana.
- **Visualización**: paquetes coloreados por clase, grosor de enlace logarítmico según el *throughput*, gráfico apilado (por emisor o por contenido, en bytes o en mensajes) y tarjetas de métricas.
- **Controles**: iniciar/pausar, reiniciar, velocidad (x0,5 a x5 segundos simulados por segundo real), semilla, población por clase (0–40) y % de vídeo en las peticiones humanas y de bots.

> La duración de la animación de cada salto es una escala visual (350–1000 ms) para que los paquetes se vean. El motor usa siempre las latencias reales.

### 6.2 Editor de red (`/simulate`, pestaña "Editor de red")

- Herramientas: seleccionar, enlace (origen → destino), router, acceso, servidor y eliminar (también con la tecla Supr; Esc cancela).
- Los nodos nuevos reciben IP o subred libres (`addressPlanner.js`). Los enlaces nuevos heredan los parámetros típicos de la tecnología de acceso, o los del núcleo.
- Panel de propiedades por tipo de elemento. Al cambiar la tecnología de un acceso se restablecen los agentes alojados y el nombre por defecto.
- **Validación en vivo** (`topologyValidator.js`). Los errores bloquean la simulación; los avisos no.
  - Errores: IP no válida o repetida, CIDR no válido (prefijo 8–30), subredes solapadas, IP dentro de una subred de acceso, enlaces con valores imposibles, nodos aislados y subred sin capacidad para sus agentes.
  - Avisos: acceso sin agentes, clase sin red que la aloje, clase sin servidores a los que pedir y falta de Plataforma de vídeo.
- Ejemplos predefinidos (`data/topologies`), y exportar/importar experimento en JSON.
- Al aplicar, la red editada sustituye a la simulada y la simulación se reinicia.

### 6.3 Internet real (`/data`)

- País (mundial por defecto, más 13 países) y periodo (1, 7 o 28 días).
- Secciones de Radar: humanos/bots, dispositivo por clase, tipos de contenido (total/humanos/bots), quién pide vídeo/audio/imágenes y propósito de los rastreadores de IA. **Cada sección puede fallar por separado** y muestra su motivo.
- Indicadores de Ericsson (en bytes) con enlace a la fuente.
- Calibración: calcula la población y el perfil de vídeo, muestra una vista previa y al pulsar el botón abre el simulador ya calibrado.
- Segunda calibración, para la red IPv6: ver 6.6. Funciona aunque falte el token de Radar, porque usa como mínimo el dato de Ericsson.

### 6.4 Calibración (`calibration/calibrationProfile.js`)

- **Población**: se fija una base de 50 humanos (repartidos entre móvil y escritorio según Radar) y se calcula cuántos agentes automatizados hacen falta para que la fracción esperada de **peticiones** automatizadas coincida con la medida:
  `automatizados = s · H · r_humano / ((1 − s) · r_automatizado)`.
  `r_automatizado` es la media ponderada de bot y GenIA con su proporción por defecto (10:8), porque Radar no los separa. Si alguna clase supera 40, se escala todo. Los sensores no se calibran (no hay datos públicos).
- **Vídeo humano**: con la fracción de peticiones de vídeo de Radar, o con la fracción de peticiones necesaria para que el vídeo sea el X % de los **bytes** humanos (Ericsson, ≈75 %) según los tamaños de `messageCatalog.js`.
- Las tasas salen de `getExpectedRequestsPerSecond()` de cada agente: **si cambias el comportamiento de un agente, actualiza ese método**.

### 6.5 Red IPv6 y slicing (`/slicing`)

**Niveles.** La página se recorre en seis niveles (`levels/labLevels.js`, `?nivel=N` en la dirección). Cada nivel carga su red de ejemplo y fija qué simula el motor (`settings.capabilities`: plano de control, clúster, reglas y agentes), qué pestañas, opciones y elementos `data-lab-feature` se ven, y una lección con ideas clave y cosas que probar:

| Nivel | Red | Qué añade |
|---|---|---|
| 1 · IPv6 y Hop-by-Hop | `nivel-1-ipv6-hbh` | Sin controlador. «Seguir un paquete» lo anima despacio y el analizador muestra la cadena de cabeceras y qué hace cada router |
| 2 · Slicing a mano | `nivel-2-slicing-manual` | Modos de aislamiento, editor del plan de slices y la configuración que hay que escribir en cada router |
| 3 · SCTP | `nivel-3-sctp` | Solo SCTP gNB ↔ AMF: asociación, chunks, streams, pérdidas, multihoming y failover |
| 4 · SDN y contenedores | `nivel-4-sdn-contenedores` | Controlador SDN, núcleo 5G y despliegues declarados por el operador |
| 5 · Contenedores programables | `nivel-5-contenedores-programables` | Desplegar a mano, manifiestos YAML y reglas propias |
| 6 · Agentes zero-touch | `operador-multiacceso` | La red completa con agentes configurables y el transporte |

Calibrar desde `/data` abre siempre el nivel 6. Importar un experimento conserva las capacidades del nivel (`mergeImportedSettings`).

**Modelo.** Es un modelo **fluido**: cada 0,1 s simulados se calcula la demanda de cada flujo (acceso × tipo de tráfico), su ruta y, en cada recurso compartido (tramo de acceso y enlaces), una cola por slice. Lo que se anima son **paquetes trazadores** (3 por paso, elegidos con peso √demanda para que los slices pequeños se vean). Los mensajes de control no ejecutan software real: se generan con su protocolo, transporte y tamaño.

- **Aislamiento** (`queueModel.js`):
  - *Sin slicing*: una cola FIFO; todos sufren el retardo y la pérdida del más cargado.
  - *Solo DiffServ*: prioridad estricta por DSCP; protege URLLC pero puede dejar sin servicio a best effort.
  - *Network slicing*: capacidad reservada por slice (cuota), con préstamo de lo que otro slice no usa.
  - Retardo M/M/1 multiplicado por un factor de ráfagas de 25 y limitado por el búfer (30 ms en el núcleo, 60 ms en el acceso); la pérdida sale del exceso de demanda.
- **Accesos**: 5G con cuota de PRB por slice, latencia de la red de transporte N3 y UPF por slice en el borde o en el núcleo (el túnel GTP-U se ve en el disector); FTTH con reserva (T-CONT/VLAN); xDSL con prioridad (PCP); WiFi con contención (eficiencia 0,65, WMM).
- **Encaminamiento**: IGP con coste 100000/ancho de banda. Si se activa SRv6 Flex-Algo, el slice URLLC usa el algoritmo 128 (mínima latencia) con una lista de segmentos. Los routers son los únicos nodos de tránsito.
- **Slices** (`sliceCatalog.js`, `slicePlan.js`): por defecto URLLC (SST 2, 5QI 82, EF), eMBB (SST 1, 5QI 9, AF41), mMTC (SST 3, AF11) y best effort (DF). El paso de 5QI a DSCP es configuración de operador; aquí se sigue RFC 4594. Traffic Class = DSCP << 2. El plan es editable (`settings.slicePlan`, hasta 8 slices): el orden es la prioridad, `isLowLatency` decide mini-slots 5G y Flex-Algo, y cada tipo de tráfico va a una slice. Dos slices con el mismo DSCP solo se aceptan con Hop-by-Hop activo.
- **Nube** (`cloudCluster.js`): funciona con *Deployments* (nombre, imagen, router, réplicas, CPU, memoria, parámetros y origen: sistema, declarado, regla o agente) que se reconcilian con pods; si un pod no cabe se queda pendiente. Cada réplica de caché o pasarela atiende un máximo de tráfico (`capacityMbpsPerReplica`) y sus parámetros (`CACHE_HIT_RATIO`, `AGGREGATION_RATIO`) cambian el efecto en el tráfico. Los routers con CPU y memoria ejecutan pods (agente de telemetría siempre; UPF de borde, caché de vídeo y pasarela IoT cuando se declaran o un agente los pide). Ciclo: pendiente → descargando imagen (800 Mbps) → arrancando → en ejecución, más caído y terminando. La caché de vídeo sirve el 40 % de los pedidos desde el router y la pasarela IoT reduce un 40 % los bytes de IoT. El planificador tarda 0,4 s y un router conserva las imágenes que ya ha descargado (`cachedImageKeys`): otra réplica arranca sin descargarla.
- **Agentes zero-touch** (`zeroTouchAgents.js`), cada 2 s y en este orden de reglas: UPF de borde para URLLC, activar slicing, activar Flex-Algo, reequilibrar cuotas (si se equivoca, la verificación lo revierte), caché de vídeo, pasarela IoT y retirar contenedores sin uso. Guardrails: catálogo cerrado de acciones, cuotas entre 5 y 70 %, una acción cada 2 s, espera de 8 s por regla y reversión automática. Cada propuesta declara `targetIds` y una `metric` (con su función `read`); una decisión revertida no se repite hasta que cambia su métrica o se verifica otra (`hasAlreadyFailed`). Todos los umbrales y las reglas activas están en `settings.agentConfiguration` (`agentConfiguration.js`) y se cambian en la pestaña lateral Agentes.
- **Recorridos guiados** (niveles 4 a 6, `LEVEL_FEATURES.GUIDED_JOURNEY`). `LabEngine.journeyFollower` es un `DeploymentFollower` (niveles 4 y 5: petición, hueco, imagen, arranque, listo, sirviendo) o un `AgentCycleFollower` (nivel 6: observa, razona, actúa, comprueba). Los dos ofrecen lo mismo a `GuidedAdvancer`: `nextStage`, `begin`, `hasReached`, `isStuck`, `markTold` y `playbackSpeed`; un recorrido nuevo solo necesita otro seguidor y su texto. La página envía `advance-stage`, el Worker reproduce a la velocidad que pide el seguidor y devuelve `stageOutcome` en el tick en que se detiene; `snapshot.journey` lleva lo que se muestra. `launch-deployment` declara una réplica más (o mueve la que no cabía) y `crash-container` tira un pod. El efecto de un contenedor compara el tráfico actual con el que habría sin él (`cluster.withoutPod`). Con el recorrido guiado los agentes retienen cada decisión (`setHoldingDecisions`) hasta la etapa «Actúa»; al pulsar Iniciar vuelven a actuar solos.
- **Reglas del orquestador** (`orchestrationRuleEngine.js`, nivel 5): se evalúan cada 2 s; una regla se dispara una vez cuando su condición se mantiene el tiempo pedido y espera su enfriamiento antes de repetir. Sus despliegues se llaman `regla-<imagen>-<router>` (`rule-…` en inglés, `RULE_ID_PREFIX`).
- **SCTP paso a paso** (`sctp/`, nivel 3): modelo por ticks independiente del fluido (RFC 9260): TSN/SSN, SACK con bloques de huecos, retransmisión rápida tras 3 SACK, T3-rtx con RTO que se dobla, HEARTBEAT, Path.Max.Retrans = 2 y vuelta al primario. Los paquetes se animan por los dos caminos del grafo y cada uno se puede abrir chunk a chunk.
- **Plano de control** (`controlPlane.js`): arranque (OpenFlow HELLO/FEATURES, asociación SCTP de 4 pasos, NG SETUP, sesiones PDU con PFCP), políticas de slicing y SRv6, avisos de caída de enlace y telemetría gNMI. Cada mensaje suma las cabeceras IPv6, de transporte y, si toca, TLS.
- **Slices bajo el grafo**: una tarjeta por slice (SST, 5QI, DSCP, cuota, SLA, ocupación en el recurso enfocado y cumplimiento en toda la red) y el reparto del recurso enfocado (el enlace más cargado, o el enlace o acceso que se pulse en el grafo) en dos barras: *reservado por configuración* y *ocupado ahora*, con la tabla de reservado, demanda, cursado, préstamo, pérdida y cola. Pulsar una tarjeta resalta los paquetes y carriles de esa slice.
- **Carriles por slice** (interruptor en la leyenda): cada enlace se dibuja con un carril de color por slice cuyo grosor crece con la raíz del tráfico cursado.
- **Ver mientras se cambian parámetros**: botón *Pantalla completa* (grafo y panel lateral; el observatorio pasa a un cajón) y miniatura flotante del propio escenario cuando el grafo sale de la pantalla al bajar.
- **Velocidad y congelar**: velocidades x0,1 y x0,25; por debajo de x1 los paquetes también van más despacio (hasta 3 veces). *Congelar* detiene la simulación y los paquetes donde están: al pasar el ratón se ve un resumen y al pulsar, una ficha completa con acceso directo a sus cabeceras en el disector. Pulsar un paquete en movimiento congela la vista.
- **Pestañas laterales**: Simulación (reproducción, aislamiento, funciones, carga global), Tráfico (escenarios, demanda por acceso y tipo, detalle 5G, cortar enlaces), Slices (editor del plan y configuración por router), SCTP, Contenedores (formulario, YAML y reglas), Agentes (reglas y parámetros) y Editor de red. Cada nivel muestra solo las suyas.
- **Observatorio**: Slices (tabla con cuotas editables, latencia en el tiempo, SLA por acceso), Nube y contenedores (con la tabla de Deployments), Agentes zero-touch, SCTP paso a paso, Control y usuario (bytes de cada plano, diagrama de secuencia y registro), Paquete IPv6 (cabeceras por salto: L2, túnel N3, IPv6, Hop-by-Hop con el ID de slice, SRH, transporte y aplicación) y Transporte.
- **Transporte** (`transport/`): modelo por rondas (RTT) independiente del fluido, con tres flujos (señalización, voz y vídeo) y dos caminos calculados sobre la red. Compara SCTP, TCP, QUIC y UDP: el bloqueo de cabeza de línea de TCP frente a los streams independientes de SCTP y QUIC, la pérdida sin recuperación de UDP, la ventana de congestión, los RTT antes de enviar datos, el *failover* de SCTP tras 3 retransmisiones (vuelve al principal cuando responde el HEARTBEAT), la migración de QUIC tras 2 PTO con PATH_CHALLENGE/PATH_RESPONSE y ventana reiniciada (se queda en el camino nuevo) y los 4 RTT que tarda el IGP en reconverger para TCP y UDP. El comportamiento de cada protocolo se declara en `transportProtocols.js` (`isReliable`, `hasIndependentStreams`, `pathRecovery`). Los cortes de enlace se comparten con la simulación principal.
- **Editor**: el mismo `TopologyEditor` con `IPV6_EDITOR_PROFILE`. Valida una única nube sin enlaces de datos, loopbacks y localizadores SRv6 únicos, prefijos sin solapes, cada acceso conectado a un router, recursos de los routers, suma de PRB (aviso) y conectividad del plano de datos.

### 6.6 Ayuda y documentación

- **Mostrar ayuda** (casilla de la cabecera, en todas las páginas, activada por defecto): subraya las siglas y los términos de `help/helpGlossary.js` dentro de `<main>` y los explica al pasar el ratón o al tocarlos, con un enlace al capítulo de la guía de conceptos. No se anotan botones, campos de formulario, lienzos ni lo marcado con `data-help-skip`; en enlaces, `summary` y pestañas el clic conserva su función. Los paneles se redibujan muchas veces por segundo, así que un `MutationObserver` anota el texto nuevo una vez por fotograma. Lo dibujado en lienzos se explica aparte: los nodos del grafo (`topologyNodeHelp.js` con `TopologyView.onNodeHover`) y, en el laboratorio, los contenedores (`ipv6Lab/help/containerHelpHover.js`, que pregunta a `ContainerOverlay.findPodAt`).
- **Documentación** (`/documentation`, también `/documentacion`): muestra en un visor la memoria y la guía de conceptos en el idioma de la página (`documentation/documentCatalog.js`) y permite abrirlas o descargarlas en Word. Los PDF se generan a partir de los .docx; si se regeneran, hay que revisar las páginas de cada idioma en `conceptGuide.js`. El glosario de la ayuda tiene los textos y las grafías en los dos idiomas (por ejemplo, `GenIA` y `GenAI`).

### 6.7 Calibración de la red IPv6 (`ipv6Lab/calibration/ipv6CalibrationProfile.js`)

Mantiene el tráfico total ofrecido y cambia solo su reparto. Cada dato es opcional:
- **Vídeo en 5G**: el vídeo pasa a ser el X % de los bytes de cada acceso 5G (Ericsson, ≈75 %); el resto conserva sus proporciones.
- **Automatizado** (Radar, humanos/bots): la mensajería JSON/texto se multiplica por 1/(1 − s), como máximo ×5, y se renormaliza.
- **Móvil** (Radar, dispositivos humanos): los accesos radio (5G y WiFi) pasan a llevar esa fracción del total y los cableados (FTTH y xDSL) el resto. Es una aproximación.

### 6.8 Idiomas

- **Elección**: el selector EN/ES de la cabecera (`i18n/languageSwitcher.js`) guarda la cookie `lang` (un año) y recarga la página. Sin cookie, el idioma es el inglés.
- **Servidor**: `services/i18n/languageMiddleware.js` lee la cookie y deja `req.language` y `req.tr` para las rutas (títulos, mensajes de error de `/api/radar`) y `language` y `tr` para las vistas (`<html lang="<%= language %>">`, `<%= tr('…', '…') %>`). Los párrafos largos usan `<% if (language === 'es') { %>`.
- **Navegador**: `i18n/language.js` saca el idioma de `<html lang>` una vez y exporta `tr(textoEnEspañol, textoEnInglés)`. Como cambiar de idioma recarga la página, los catálogos pueden resolver sus textos al cargar el módulo. Los Workers reciben el idioma en la URL (`withLanguageQuery`), así que los textos que generan los motores (eventos, agentes, mensajes de control) salen ya en el idioma de la página. Los números usan `DECIMAL_SEPARATOR` (coma en español, punto en inglés).
- **Redes de ejemplo**: los JSON de `data/` siguen en español; `/api/*` traduce `name`, `description`, `label`, `title`, `period` y `note` con `data/translations/en.json` cuando el idioma es inglés. Las redes que crea o importa el usuario conservan sus nombres.
- **Identificadores visibles** que dependen del idioma: prefijo de las reglas (`regla-`/`rule-`), nombres de los despliegues declarados por los niveles y prefijos de los nodos nuevos del editor.

### 6.9 Blockchain PoW sobre Chord (`/blockchain`)

El documento que lo inspiró proponía estudiar la prueba de trabajo sobre la red IPv6. La página reutiliza esa red y añade dos aplicaciones en los equipos terminales: **RedP2PAcademica** (un anillo Chord) y **BLKacademica** (una blockchain con prueba de trabajo y modelo de cuentas). La interfaz deja claro que **ninguna blockchain real difunde por Chord**: Bitcoin usa gossip sobre un grafo aleatorio. Aquí se usa Chord porque hace visibles el overlay, su mantenimiento y sus ataques.

**Niveles** (`levels/blockchainLevels.js`, `?nivel=N`), todos sobre la red `data/blockchainTopologies/red-p2p-academica.json` (5 routers y 16 terminales, cada uno con su /64):

| Nivel | Qué añade |
|---|---|
| 1 · Anillo Chord | 10 peers con identificadores de 8 bits, tablas de fingers y búsquedas `find_successor` recursivas; cada salto del overlay se dibuja con su ruta IPv6 |
| 2 · Churn y estabilización | Altas, salidas y fallos (o churn automático); `stabilize`, `notify`, `fix_fingers` y `check_predecessor` reparan el anillo |
| 3 · Transacciones y difusión | Una cartera por terminal (1000 TRC), transacciones firmadas, clientes ligeros por HTTP/3, difusión El-Ansary o gossip, mempools, alteraciones y dobles gastos |
| 4 · Minería con prueba de trabajo | Cuatro mineros, cabeceras de 80 bytes, hash real, INV/GETDATA/BLOCK, pruebas de Merkle y reajuste de dificultad |
| 5 · Forks, latencia y dificultad | Multiplicador de latencia, bloques huérfanos frente a 1 − e^(−τ/T), reorganizaciones e histograma del tiempo entre bloques |
| 6 · Ataques al consenso | Atacante ET16: doble gasto del 51 % contra un comerciante, minería egoísta y eclipse fabricando identificadores, con la mitigación del /64 |

**Modelo.**
- **Red subyacente**: rutas Dijkstra entre terminales en las que solo transitan los routers (`IpTransport`). Cada mensaje del overlay paga IPv6 + UDP + cabecera corta QUIC + trama STREAM + etiqueta AEAD (78 bytes). El primer mensaje entre dos peers abre la conexión QUIC (Initial y Handshake, 1 RTT). Un peer caído se detecta a los max(0,3 s, 3 RTT).
- **Chord**: m = 8 (256 posiciones) para que el anillo y las tablas se puedan leer; lista de sucesores de longitud 3. Los niveles empiezan con el anillo ya convergido (`startIdealRing`). La salud del anillo compara cada tabla con la ideal.
- **Criptografía**: SHA-256, HMAC y secp256k1 están escritos en `blockchain/crypto/` con BigInt y comprobados con el `crypto` de Node. Las firmas siguen RFC 6979 con S baja. Verificar cuesta ≈ 17 ms, así que `SignatureVerifier` y `BlockStore` validan cada transacción y cada bloque **una sola vez** y todos los peers reutilizan el veredicto (todos llegarían al mismo).
- **Modelo de cuentas**: `{ from, to, amount, fee, nonce }` firmado sobre el SHA-256 de `from|to|amount|fee|nonce`; dirección = 20 primeros bytes del SHA-256 de la clave pública comprimida. La mempool conserva la primera transacción vista por remitente y nonce (las siguientes son dobles gastos) y la plantilla de bloque toma, por remitente y en orden de nonce, las comisiones más altas primero (máximo 8 por bloque).
- **Bloques**: cabecera de 80 bytes como en Bitcoin (números little-endian); el hash es SHA-256d mostrado en el orden en que se calcula. Objetivo = 2^256 / D − 1 en forma compacta (`bits`). D inicial = 60 000 intentos (red de 6000 H/s, T = 10 s). Reajuste cada 10 bloques, limitado a ×4. La punta es el bloque con más trabajo acumulado; en un empate se queda el primero visto.
- **Minería híbrida**: cada minero sortea su próximo acierto con una exponencial de media D / hash rate y vuelve a sortear cuando cambia su punta (sin memoria). Cuando toca, el nonce se busca de verdad (≈ 60 000 SHA-256d), así que todos los bloques llevan una prueba válida. El **minero observado** (ET3) hashea de verdad entre eventos de la simulación (gancho `beforeEvent` del planificador) y sus bloques aparecen cuando un hash cae bajo el objetivo.
- **Propagación**: transacciones por El-Ansary (cada finger en (n, límite) se encarga del arco hasta el siguiente finger: N − 1 mensajes) o gossip a 3 vecinos al azar; bloques con INV a todos los vecinos del overlay, GETDATA al primero que anuncia y BLOCK. Los terminales que no son peers son clientes ligeros: POST /tx por HTTP/3 al peer con menor RTT (202, 400, 409 o 422).
- **Ataques** (`attackCoordinator.js`): ET16 mina con la parte del total elegida. *Doble gasto*: paga 400 TRC a ET12 en público y mina en secreto una rama donde van a ET15; la publica cuando el comerciante tiene z confirmaciones y la rama es más larga, y se rinde 5 bloques atrás. *Minería egoísta*: máquina de estados de Eyal–Sirer (revelar en empate, ganar por uno, mantener la ventaja). *Eclipse*: prueba direcciones de su /64 hasta que H(IPv6 ‖ puerto) cae en las 3 posiciones anteriores a la víctima y en los inicios de sus fingers; los Sybils son peers virtuales en ET16 (`PeerNetwork.addVirtualPeer`) que no reenvían nada. Con `idFromPrefixOnly` todas las direcciones dan el mismo ID y los repetidos se rechazan.

**Escenario**: el grafo y el anillo lado a lado (selector Red / Ambos / Anillo), con los controles del laboratorio IPv6 reutilizados de `ipv6Lab/ui/stageViewModes.js`: **Congelar** (un clic en un paquete abre su ficha y «Ver sus capas» lo abre en la pestaña Mensajes), **Pantalla completa** y la miniatura flotante. **Paso** avanza la simulación hasta que ocurre algo visible y el **narrador** lo explica en una frase (`messageNarration.js`); en marcha, el narrador cuenta los bloques minados, la propagación completa, las búsquedas terminadas y las transacciones rechazadas. La barra **Mostrar mensajes** (todos, mi pago o solo de un nodo) filtra a la vez los paquetes del grafo, el narrador y «Paso»; con un nodo, cada mensaje se marca como «sale» o «entra» con su color, y elegir otro nodo en el grafo cambia el filtro. Cada nivel tiene 3–4 **retos** que se marcan solos.

**Bloques, papeles y monedas** (niveles 3–6). Encima del grafo, la **franja de la cadena** muestra la mejor cadena: cada bloque con el color de su minero, sus transacciones, lo que pagó (recompensa + comisiones), cuántos peers lo tienen y sus confirmaciones; los huérfanos cuelgan debajo, marcados como sin cobrar, y una tarjeta discontinua es el bloque que se está minando. En el grafo cada terminal muestra su **papel** (rayo: minero; pila de bloques: nodo completo; móvil: cliente ligero), su **saldo** en la mejor punta, un borde discontinuo mientras le falta el último bloque, un halo verde cuando valida y adopta uno y uno dorado cuando su bloque entra en la cadena. Los cambios de saldo suben desde los nodos (recompensa, cobro, pago o recompensa perdida por un huérfano). Estos niveles se abren en la vista Red, con el bloque en construcción al lado.

**Salir y fallar no son lo mismo.** *Salir* cierra la aplicación: el peer avisa con `LEAVE`, el equipo sigue encendido y, desde el nivel 3, actúa como cliente ligero. *Fallar* apaga el equipo (`PeerNetwork.crashedPeerIds`): no envía, no mina, no firma pagos ni responde a HTTP/3 hasta que se pulsa «Encender». Los demás le siguen escribiendo hasta que vence su tiempo de espera; esos mensajes llevan `lossCause` (`crashed` o `left`), se detienen en el router si el equipo está apagado y el narrador lo explica. Los sucesos `silence` y `forgotten` dicen quién lo nota y cuánto tarda el anillo en olvidarlo.

**Sigue tu pago** (dentro del escenario, también en pantalla completa). Una tira de siete etapas (firmado, entregado, mempools, elegido, sellado, cobrado, confirmado) con la explicación de la que se elija. El botón **Enviar un pago / Siguiente etapa** lleva la simulación hasta la etapa siguiente y se detiene. Las líneas del narrador que tratan de ese pago llevan el número de su etapa. A la derecha del grafo, los **monederos** de quien paga, quien cobra y quien mina, con lo pendiente y lo ya movido, la **carrera** (`miningRaceView.js`), con un carril por minero: intentos hechos en este bloque, probabilidad de ganar y si lleva el pago; y el **constructor de bloques**: la mempool del minero observado y su bloque candidato, con cada nonce y el hash que da. Los intentos de ET3 se cuentan; los de los demás son hash rate × tiempo. Al sellarse, el bloque vuela del terminal del ganador a la franja (`blockFlight.js`) y los demás carriles tiran su candidato. Los pagos automáticos no usan los monederos del pago que se sigue, para que las cuentas cuadren a simple vista. Bajo el escenario, **Quién cobra** compara la parte del hash rate de cada minero con su parte de los bloques y lo que ha ganado.

**Observatorio**: búsquedas, peer (tabla de fingers frente a la ideal), cuentas y mempool, cadena (árbol de bloques del peer elegido y detalle de bloque con los 80 bytes y la prueba de Merkle), minería (nonces y hashes en directo), forks, ataque, mensajes (cada mensaje con sus capas IPv6, UDP, QUIC, HTTP/3 o P2P) y métricas.
---

## 7. Formatos de datos

### 7.1 Topología (`data/topologies/*.json`)
```json
{
  "name": "Nombre visible",
  "description": "Texto libre",
  "nodes": [
    { "id": "R1", "type": "router", "label": "R1", "ip": "10.0.0.1", "position": { "x": 300, "y": 220 } },
    { "id": "ran5g", "type": "access", "label": "Acceso 5G", "accessTechnology": "5g",
      "subnet": "10.2.0.0/24", "hostedAgentClasses": ["human-mobile"], "position": { "x": 100, "y": 330 } },
    { "id": "web", "type": "server", "label": "Servidor web", "service": "web", "ip": "10.10.0.20", "position": { "x": 720, "y": 60 } }
  ],
  "links": [
    { "id": "ran5g-R1", "source": "ran5g", "target": "R1", "latencyMs": 15, "bandwidthMbps": 300, "lossRate": 0.005 }
  ]
}
```
- `accessTechnology`: `ftth`, `5g`, `wifi`, `lpwan`, `datacenter` (ver `networkCatalog.js`).
- `service`: `web`, `social`, `video`, `iot`.
- Convención de direcciones: routers `10.0.0.x`, accesos `10.N.0.0/24`, servidores `10.10.0.x`. La `.1` de cada subred de acceso es la pasarela.
- Para añadir un ejemplo basta con dejar un `.json` nuevo en `data/topologies/` (nombre en minúsculas, dígitos y guiones) y añadir la versión en inglés de sus textos en `data/translations/en.json`.

### 7.2 Experimento exportado
```json
{
  "formatVersion": 1,
  "exportedAt": "ISO-8601",
  "topology": { "...": "topología como en 7.1" },
  "simulation": {
    "seed": 42,
    "populationByClass": { "human-mobile": 12, "human-desktop": 8, "bot": 10, "genai": 8, "sensor": 15 },
    "trafficProfile": { "videoRequestShareByGroup": { "human": 0.1, "bot": 0.01 } }
  }
}
```
La importación acepta también una topología suelta (sin `topology` ni `simulation`).

### 7.3 Ventana de métricas (Worker → página)
```js
{
  startTime, endTime,                     // segundos simulados
  bytesByClass, messagesByClass,          // { 'human-mobile': n, ... }
  bytesByCategory, messagesByCategory,    // { web, social, video, telemetry }
  bytesByCategoryAndClass,                // { video: { bot: n, ... }, ... }
  bytesByLinkId,                          // { 'R1-R2': n, ... }
  droppedMessages
}
```

### 7.4 Respuesta de `/api/radar/overview?location=ES&dateRange=7d`
```js
{
  location: 'ES' | null, dateRange: '7d', lastUpdated, retrievedAt,
  sections: {
    humanVsBot:           { status: 'ok', shares: { human, bot } },
    devicesByClass:       { status: 'ok', shares: { human: { mobile, desktop, other }, bot: {...} } },
    contentTypes:         { status: 'ok', shares: { all: { html, images, video, ... }, human: {...}, bot: {...} } },
    multimediaHumanVsBot: { status: 'ok', shares: { video: { human, bot }, audio: {...}, images: {...} } },
    aiCrawlPurpose:       { status: 'error', message: '...' }   // ejemplo de sección fallida
  }
}
```
Valores en %. Las claves de Radar se normalizan a `snake_case` en minúsculas. Errores: 400 (parámetros no válidos), 503 `missing-token`, 502 `invalid-token` o `radar-unavailable`. El `message` de cada error viene en el idioma de la petición.

### 7.5 Perfil de calibración (localStorage `tarce.calibrationProfile`)
```js
{ createdAt, sourceDescription, inputs: {...},
  simulation: { populationByClass, trafficProfile } }
```
Solo se aplica si el simulador se abre con `/simulate?calibracion=1`. El parámetro se borra de la URL al aplicarlo.

### 7.6 Topología IPv6 (`data/ipv6Topologies/*.json`)
```js
{ id, name,
  nodes: [
    { id: 'nube', type: 'cloud', label, position, controlChannelLatencyMs },
    { id: 'R2', type: 'router', label, loopback: '2001:db8::2', srv6Locator: 'fc00:0:2::/48',
      cpuMillicores: 8000, memoryMiB: 16384, position },
    { id: 'RA1', type: 'access', label, accessTechnology: '5g' | 'ftth' | 'xdsl' | 'wifi',
      prefix: '2001:db8:a1::/48', capacityMbps, demandMbpsByType: { video, voice, iot, messaging },
      fiveG: { prbSharePercentBySlice, transportLatencyMs, centralUpfLatencyMs, upfPlacementBySlice }, position },
    { id: 'DN1', type: 'server', label, prefix: '2001:db8:d1::/48', position }
  ],
  links: [{ id, source, target, latencyMs, bandwidthMbps, lossRate }] }
```
Los campos que faltan se completan al normalizar (`ipv6TopologyProfile.js`). La nube no tiene enlaces de datos: los canales de control se dibujan como elementos extra.

Los ajustes de un nivel (`page/levelSettings.js`) añaden a los de siempre:
```js
{ capabilities: { controlPlane, cluster, orchestrationRules, agents },
  slicePlan: { slices: [{ id, label, name, sst, sliceDifferentiator, fiveQi, dscpName, dscp, color,
                          latencyTargetMs, lossTargetPercent, defaultSharePercent, isLowLatency }],
               sliceIdByTrafficType: { video, voice, iot, messaging } },
  declaredDeployments: [{ name, imageId, nodeId, replicas, cpuMillicores, memoryMiB, parameters }],
  orchestrationRules: [{ id, isEnabled, cooldownSeconds,
                         condition: { metric, trafficTypeId, nodeId, linkId, sliceId, comparator, threshold, durationSeconds },
                         action: { type: 'deploy' | 'scale' | 'remove', imageId, nodeId, replicas } }],
  agentConfiguration: { enabledRuleIds: [...], parameters: { complianceThresholdPercent, ... } } }
```
Los manifiestos YAML son `apps/v1 Deployment` con `spec.replicas`, `spec.template.spec.nodeName` y un contenedor (`image`, `resources.requests.cpu` como `1500m` o `1.5`, `memory` como `512Mi` o `4Gi`, y `env`). Varios documentos se separan con `---`.

### 7.7 Perfil de calibración IPv6 (localStorage `tarce.ipv6CalibrationProfile`)
```js
{ createdAt, sourceDescription,
  inputs: { mobileVideoByteShare, automatedRequestShare, humanMobileShare } }  // cada uno puede ser null
```
Se aplica al abrir `/slicing?calibracion=1`.

### 7.8 Topología de la blockchain (`data/blockchainTopologies/*.json`)
```js
{ name, description,
  nodes: [ { id: 'R1', type: 'router', label, loopback: '2001:db8::1', position },
           { id: 'ET1', type: 'terminal', label, prefix: '2001:db8:1:1::/64', address: '2001:db8:1:1::1', position } ],
  links: [ { id, source, target, latencyMs, bandwidthMbps } ] }
```
Las direcciones de los terminales se eligieron para que los 16 identificadores Chord sean distintos. La sirve `/api/blockchain-topologies[/:name]` con el mismo repositorio y la misma traducción que las demás redes de ejemplo.

### 7.9 Instantánea de la blockchain (Worker → página, cada 0,25 s simulados)
```js
{ time, latencyScale, peers: [{ peerId, hostId, address, prefix, chordId, isOnline, state }],
  ringHealth, lookups, counters, quicConnections, messages /* últimos 120, sin payload */, events,
  ledger: { coin, parameters, wallets, broadcastMode, focus /* cuentas, mempool y cadena del peer elegido */,
            bestHeight, blocks /* con isMain, reward, fees */, peerTips, transactions, blockPropagation, mining, forks,
            attack, lastSigned, balances, earnings, paymentJourney, counters } }
```
`balances` son los de la mejor punta, `earnings` suma recompensa y comisiones por minero en la mejor cadena (los bloques huérfanos no cobran) y `paymentJourney` sigue el último pago del usuario (pasarela y estado HTTP, peers que lo tienen, bloque que lo incluye y sus confirmaciones).
`ledger` solo existe desde el nivel 3 (`settings.capabilities.ledger`). `hostId` lo llevan los peers Sybil, que no tienen nodo propio en el grafo.
---

## 8. Flujos internos

### 8.1 Protocolo página ↔ Worker
| Dirección | `type` | Datos |
|---|---|---|
| Página → Worker | `configure` | `topologyDefinition`, `populationByClass`, `seed`, `trafficProfile` (recrea el motor) |
| Página → Worker | `start` / `pause` | — |
| Página → Worker | `set-speed` | `simulatedSecondsPerRealSecond` |
| Worker → Página | `ready` | `agentCountByNodeId` |
| Worker → Página | `tick` (cada 50 ms reales) | `currentTime`, `transmissions` (máx. 120, solo para animar), `completedWindows`, `contentStatistics` |

El Worker se crea con `?lang=` en su URL para que sus textos salgan en el idioma de la página.

### 8.2 Ciclo del motor (`SimulationEngine`)
1. `agent-activation` → `agent.act(context)` → `context.sendToService(...)` → `transmit(message)`.
2. `transmit` calcula la ruta, el retardo y la pérdida, registra las métricas y la transmisión visual y, si no se pierde, programa `message-delivery`.
3. `message-delivery` en un servidor → `serverResponder` → posible respuesta programada como `message-send` 5 ms después.
4. Se programa la siguiente activación con `getNextActivationDelaySeconds`.

### 8.3 Cambios en el editor
`TopologyDocument` emite `reloaded | structure | properties | position`. La página vuelve a pintar el grafo (salvo con `position`) y el editor revalida. **El listener de la vista se registra antes que el del editor**, para que el grafo esté actualizado cuando el editor marca errores.

### 8.4 Protocolo página ↔ Worker del laboratorio IPv6
| Dirección | `type` | Datos |
|---|---|---|
| Página → Worker | `configure` | `topologyDefinition`, `settings` (recrea el motor) |
| Página → Worker | `start` / `pause` / `set-speed` | — / — / `simulatedSecondsPerRealSecond` |
| Página → Worker | `update-settings` | `changes` (aislamiento, cuotas, Flex-Algo, agentes...) |
| Página → Worker | `set-demand` | `accessId`, `trafficTypeId`, `demandMbps` |
| Página → Worker | `set-link-state` | `linkId`, `isUp` |
| Worker → Página | `tick` (cada 50 ms reales) | `currentTime`, `transmissions` (máx. 60), `snapshot` cada 0,5 s simulados |

Cada enlace y cada acceso de la instantánea incluyen `occupancyBySlice` (`guaranteedMbps` o `null` si no hay reserva, `demandMbps`, `carriedMbps`, `lostMbps`, `borrowedMbps`, `unusedReservedMbps`, `queueDelayMs`). Los mensajes de control animados llevan `message`, `detail`, `bytes`, `fromRole` y `toRole` para la ficha del paquete.

Con la simulación en pausa, cada cambio devuelve enseguida un `tick` con una instantánea recalculada, para que el efecto se vea sin avanzar el tiempo. Los agentes también cambian ajustes: la página detecta `snapshot.settingsVersion` y actualiza los controles.

### 8.5 Piezas compartidas entre los dos simuladores
`TopologyDocument`, `TopologyView`, `TopologyEditor`, `PacketRenderer`, `RoutingTable`, `ModeTabs` y `StatusMessage` son genéricos. `PacketRenderer` anima con su propio reloj para poder congelarse (`setFrozen`), ralentizarse (`setAnimationSlowdown`), atenuar paquetes (`setEmphasis`) y localizar el paquete bajo el puntero (`findPacketAt`); Internet muerta no usa esas opciones. Todos reciben un **perfil** (normalización y valores por defecto), una **presentación** (estilos y etiquetas) o un **perfil de editor** (campos, validación y ejemplos). Cada simulador tiene los suyos: `deadInternet*` e `ipv6*`.

### 8.6 Protocolo página ↔ Worker de la blockchain
| Sentido | `type` | Datos |
|---|---|---|
| Página → Worker | `configure` | `topologyDefinition`, `settings` (recrea el motor; con `capabilities.ledger` añade `createLedgerExtension`) |
| Página → Worker | `start` / `pause` / `set-speed` | — / — / `simulatedSecondsPerRealSecond` |
| Página → Worker | `set-view` | `showMaintenance` (los mensajes de mantenimiento de Chord no se animan si no se pide) |
| Página → Worker | `command` | `{ action, … }`: `join`, `leave`, `fail`, `lookup`, `churn`, `set-latency-scale`, `focus`, `send-transaction`, `double-spend`, `set-broadcast-mode`, `set-transaction-rate`, `set-hashrate`, `set-attacker-share`, `launch-double-spend`, `set-selfish`, `launch-eclipse` |
| Página → Worker | `inspect-message` / `inspect` | `messageId` / `kind: 'block'`, `identifier` (hash) |
| Página → Worker | `step` | — (pausa y avanza en incrementos de 0,01 s, como mucho 30 s, o 120 s siguiendo un pago, hasta que ocurre algo que el filtro deja pasar) |
| Página → Worker | `advance-stage` | — (avanza hasta la siguiente etapa del pago y se detiene) |
| Página → Worker | `set-filter` | `mode` (`all`, `payment`, `node`), `nodeId` |
| Worker → Página | `tick` (cada 50 ms reales) | `currentTime`, `transmissions` (máx. 70), `snapshot` cada 0,25 s simulados |
| Worker → Página | `tick` | además `narration` (`messages` y `events` con su `paymentStage` y su `flow`) y `playbackSpeed`; tras `step`, `isStep` e `isStepEmpty`; al llegar a una etapa, `stageOutcome` |
| Worker → Página | `message-detail` / `inspection` | entrada completa del registro / detalle de bloque (bytes de cabecera, objetivo, transacciones, niveles de Merkle) |

El motor se amplía con `extensions`: fábricas `(engine) => ({ beforeEvent, handleCommand, extendSnapshot, inspect })`. El libro mayor es una de ellas; los niveles 1 y 2 funcionan sin él.
---

## 9. Cómo extender

### Añadir un tipo de agente
1. Crear `agents/nuevoAgent.js` extendiendo `Agent`: `static getExpectedRequestsPerSecond()`, `getNextActivationDelaySeconds()` y `act()`.
2. Añadir la clase en `shared/trafficClasses.js` (id, etiqueta, color, `isHuman`, `defaultPopulation`).
3. Registrarla en `AGENT_TYPE_BY_TRAFFIC_CLASS` (`agents/agentFactory.js`).
4. Añadir los servicios que necesita en `SERVICE_REQUIRED_BY_CLASS` (`topology/topologyValidator.js`).
5. Opcional: añadirla a `defaultHostedClasses` de alguna tecnología (`networkCatalog.js`).

### Añadir un servicio o servidor
1. `SERVER_SERVICES` en `networkCatalog.js`.
2. Tamaño de respuesta en `messageCatalog.js` y, si cambia el comportamiento, `serverResponder.js`.
3. Categoría en `shared/contentCategories.js` (`CONTENT_CATEGORIES` y `CONTENT_CATEGORY_BY_SERVICE`).

### Añadir una sección de Radar
1. Consulta en `RADAR_QUERIES` y sección en `SECTION_QUERIES` (`services/radarOverview.js`), más su caso en `buildSection`.
2. Tarjeta en `views/data.ejs` y su caso en `realData/overviewDashboard.js` (gráfico y `buildChartData`).
3. Etiquetas nuevas en `realData/radarLabels.js`.

### Laboratorio IPv6
- **Tipo de tráfico**: `ipv6Lab/catalog/trafficTypes.js` (slice, protocolo, tamaño, dirección, carga de ejemplo). La demanda por defecto de cada tecnología está en `accessTechnologies.js`.
- **Slice**: `sliceCatalog.js` (y su cuota en `createDefaultSliceShares`); en 5G, también su cuota de PRB en `createDefaultFiveGConfiguration`.
- **Tecnología de acceso**: `accessTechnologies.js` (capacidad, latencia, modelo de aislamiento, marcado L2) y su estilo en `ipv6Presentation.js`.
- **Microservicio**: `microserviceCatalog.js` y, si cambia el tráfico, su efecto en `trafficModel.js`.
- **Regla de agente**: un método más en `zeroTouchAgents.js`, en el orden deseado de `evaluate`, que devuelva una tarjeta con lo observado, lo razonado y la acción.
- **Protocolo de control**: `protocolCatalog.js` y los envíos en `controlPlane.js`.
- **Nivel**: una entrada en `LAB_LEVELS` (red, capacidades, ajustes, pestañas, opciones, `features` y lección) y su red en `data/ipv6Topologies/`. Un elemento nuevo de la página que dependa del nivel lleva `data-lab-feature` con un valor de `LEVEL_FEATURES`.
- **Parámetro de agente**: `AGENT_PARAMETERS` en `agentConfiguration.js` y su uso en `zeroTouchAgents.js` (`this.configuration.parameters`). El panel lo muestra solo.
- **Métrica de regla**: `RULE_METRICS` y su caso en `measure` (`orchestrationRuleEngine.js`).

### Blockchain
- **Tipo de mensaje**: `MESSAGE_TYPES` y `CATEGORY_BY_TYPE` en `blockchain/network/messageCatalog.js` (tamaño, capa y propósito en los dos idiomas), sus campos en `headerStack.js` y un manejador registrado con `peerNetwork.registerHandler(type, handler)`.
- **Regla de consenso**: `ledger/ledgerParameters.js` (recompensa, tiempo de bloque, intervalo de reajuste, tamaño de bloque) y la comprobación en `BlockStore.findRejection`.
- **Nivel**: una entrada en `BLOCKCHAIN_LEVELS` (ajustes, `sideTabs`, `observatoryTabs`, `features` y lección). Los elementos de la página que dependen del nivel llevan `data-blockchain-feature`.
- **Estrategia de ataque**: una clase con `onPrivateBlock(entry)` y `onPublicTip()` (y si hace falta `selectTransactions`) en `attackStrategies.js`, puesta con `AttackerMiner.setStrategy` desde `attackCoordinator.js`.
- **Extensión del motor**: una fábrica que devuelva `{ beforeEvent, handleCommand, extendSnapshot, inspect }`, añadida en `blockchainWorker.js`.

### Añadir o cambiar un texto de la interfaz
- En una vista: `<%= tr('Texto en español', 'English text') %>`.
- En un módulo: `import { tr } from '…/i18n/language.js'` y `tr('Texto en español', 'English text')`; con plantillas, las dos versiones llevan las mismas `${…}`.
- En una red de ejemplo: el texto en español en el JSON y su traducción en `data/translations/en.json`.
- En la memoria o la guía de conceptos: hay que regenerar los dos idiomas.

### Añadir un término a la ayuda
Una entrada en `help/helpGlossary.js` con sus grafías exactas (`terms`, distingue mayúsculas; usa `tr([...], [...])` si cambian con el idioma), el título, el nombre completo, una explicación corta en los dos idiomas y el capítulo de la guía de conceptos. Para un elemento dibujado en un lienzo, su texto va en el describidor de esa página (`deadInternetElementHelp.js` o `ipv6Lab/help/labElementHelp.js`).

### Añadir una métrica
1. Contadores en `metricsCollector.js` (`createWindow` y `recordTransmission`).
2. Pintado en `visualization/statsPanel.js` o en `trafficShareChart.js` (`CHART_GROUPINGS`).

---

## 10. Convenciones de código

- **No eliminar comentarios existentes.** Los comentarios nuevos van en inglés, son mínimos y solo explican lo que no es evidente.
- **Nombres descriptivos** (`latencyMs`, `trafficClassId`, `automatedRequestShare`). Nada de `d`, `tmp` o `x2`.
- **Separar responsabilidades**: un archivo por pieza. No meter una funcionalidad nueva entera en una sola clase.
- **Respetar el estilo de cada zona**:
  - Servidor (`app.js`, `routes/`, `services/`): CommonJS, `var` y `function` como en `express-generator`, con `async/await` donde haga falta.
  - Cliente (`public/javascripts/`): módulos ES, `class`, `const`/`let`, funciones flecha.
- Constantes con nombre en `UPPER_SNAKE_CASE` al principio del archivo, en lugar de números sueltos.
- Textos de interfaz en inglés y español (`tr`), siempre los dos; identificadores y comentarios en inglés.
- Nada de `alert`, `confirm` ni `prompt`: los mensajes van en la página (`StatusMessage`, `ValidationPanel`).
- Accesibilidad: etiquetas en los controles, `aria-live` en mensajes dinámicos, foco visible y respeto a `prefers-reduced-motion`.
- Para un asistente de IA: si falta un archivo para entender el contexto, **pedirlo antes de suponer** su contenido.

---

## 11. Cómo probar

No hay framework de tests. Lo que se ha usado hasta ahora:

- **Motor sin navegador**: como el motor no usa el DOM, se puede importar desde Node:
  ```js
  const { SimulationEngine } = await import('./public/javascripts/simulation/simulationEngine.js');
  const engine = new SimulationEngine({ topologyDefinition, populationByClass, seed: 42 });
  engine.advanceTo(60);
  console.log(engine.drainCompletedWindows(), engine.getContentStatistics());
  ```
  Con la misma semilla, el resultado debe ser idéntico. En Node el idioma es el inglés.
- **API de Radar falsa**: arrancar un servidor local que imite `/http/summary/:dimension` y `/ai/bots/summary/:dimension`, y lanzar la app con `RADAR_API_BASE_URL=http://localhost:PUERTO` y un token cualquiera.
- **Navegador sin interfaz** (Playwright/Chrome) para recorrer los flujos: simular, editar, validar, exportar/importar y calibrar. Para probar en español, añadir la cookie `lang=es` al contexto del navegador.
- **Laboratorio IPv6 sin navegador**:
  ```js
  const { LabEngine } = await import('./public/javascripts/ipv6Lab/engine/labEngine.js');
  const { createDefaultLabSettings } = await import('./public/javascripts/ipv6Lab/catalog/labSettings.js');
  const { IPV6_TOPOLOGY_PROFILE } = await import('./public/javascripts/ipv6Lab/topology/ipv6TopologyProfile.js');
  const topologyDefinition = IPV6_TOPOLOGY_PROFILE.normalize(rawJson);
  const settings = { ...createDefaultLabSettings(), slicingMode: 'none', zeroTouchEnabled: false };
  const engine = new LabEngine({ topologyDefinition, settings });
  engine.advanceTo(30);
  console.log(engine.buildSnapshot().slices);
  ```
  Con el ejemplo "Cuello de botella", URLLC pierde ≈8 % sin slicing y ≈0,03 % con slicing.
- **Blockchain sin navegador**:
  ```js
  const { BlockchainEngine } = await import('./public/javascripts/blockchain/engine/blockchainEngine.js');
  const { createLedgerExtension } = await import('./public/javascripts/blockchain/engine/ledgerExtension.js');
  const settings = { seed: 41, initialPeerIds: ['ET1', 'ET3', 'ET6', 'ET11', 'ET14'], capabilities: { ledger: true },
    ledger: { broadcastMode: 'chord', transactionsPerMinute: 6, miners: [{ peerId: 'ET6', hashrate: 6000 }] } };
  const engine = new BlockchainEngine({ topologyDefinition, settings, extensions: [createLedgerExtension] });
  engine.advanceTo(300);
  console.log(engine.buildSnapshot().ledger.bestHeight);
  ```
  Comprobaciones usadas durante el desarrollo: firmas verificadas con el `crypto` de Node (`ieee-p1363`), búsquedas que acaban en el dueño ideal tras el churn, saldos que suman 16 × 1000 + 50 × altura, cuota de bloques de un minero cercana a su cuota de hash rate, bloques huérfanos cercanos a 1 − e^(−τ/T) y la víctima de un eclipse detenida en su altura.
- Comprobaciones manuales mínimas antes de subir: `/`, `/simulate` (iniciar, editor, aplicar), `/slicing` (los seis niveles: seguir un paquete en el 1, aplicar un plan en el 2, abrir la asociación y cortar el camino en el 3, ver los pods en el 4, aplicar un YAML y una regla en el 5, cambiar un parámetro de agente en el 6; además escenario, cortar enlace y editor), `/data` (con y sin token, y los dos botones de calibrar) y la consola sin errores, **en los dos idiomas**. En `/blockchain`, recorre además los seis niveles: una búsqueda en el 1, un fallo en el 2, un pago, una transacción alterada y un doble gasto en el 3, abrir un bloque en el 4, latencia ×20 en el 5 y los tres ataques, con y sin mitigación, en el 6.

---

## 12. Limitaciones conocidas

- La red es un modelo abstracto: sin colas, sin TCP, sin BGP/OSPF real, con rutas estáticas.
- Radar mide **peticiones HTTP en la red de Cloudflare**, no bytes ni todo Internet. "Móvil" es el dispositivo declarado. Las grandes plataformas de vídeo usan sus propias CDN, así que el vídeo aparece infrarrepresentado en Radar.
- Ericsson mide bytes en redes móviles, pero no separa humanos de bots.
- No hay fuente pública del tráfico IoT: los sensores son un supuesto del modelo.
- Las respuestas reales de Radar se han probado contra una API simulada. Si alguna sección muestra "Sin datos", revisar el nombre de la dimensión o la combinación de filtros en `radarOverview.js`.
- Cargar un ejemplo o importar en el editor sustituye la red sin pedir confirmación.
- Laboratorio IPv6: es un modelo fluido con colas M/M/1 corregidas, no un simulador de paquetes; las latencias de las CDN, los tiempos de arranque de los contenedores y los tamaños de los mensajes son valores típicos, no medidos. Los agentes zero-touch son reglas, no un LLM.
- La comparación de transporte usa un modelo por rondas con una pérdida inyectada a mano; no reproduce todos los temporizadores reales (RTO, Path.Max.Retrans configurables, SACK). El nivel 3 sí los modela, pero con ticks (no milisegundos) y sin control de congestión.
- El editor YAML entiende un subconjunto: mapas y listas por sangría, escalares y comentarios; no anclas, listas entre corchetes ni textos multilínea.
- La caché de Radar es en memoria: se pierde al reiniciar el servidor (Render reinicia los servicios gratuitos tras un rato de inactividad).
- Blockchain: anillo de 8 bits en lugar de 160; usar Chord como overlay de difusión es una decisión didáctica, no lo que hacen las blockchains reales; el momento en que acierta un minero estocástico se sortea (su nonce es real); cada firma y cada bloque se verifican una vez y el veredicto se comparte; no hay scripts de transacción, UTXO ni mercado de comisiones más allá de "la comisión más alta primero".
- Los textos guardados en el navegador (descripción del perfil de calibración) conservan el idioma en que se crearon.

---

## 13. Hoja de ruta

| Iteración | Estado | Contenido |
|---|---|---|
| 1 | Hecha | Limpieza de la base de Express, navegación, router de API |
| 2 | Hecha | MVP del simulador (motor DES, agentes, animación, métricas) |
| 3 | Hecha | Editor de topología con validación e importación/exportación |
| 4 | Hecha | Internet real (Radar + Ericsson), tráfico de vídeo y calibración |
| 5 | Hecha | Red IPv6 y slicing: accesos 5G/FTTH/xDSL/WiFi, slices, SDN, contenedores, zero-touch, planos de control y usuario, SCTP/TCP/UDP y su calibración |
| 6 | Hecha | Laboratorio en seis niveles, modo de ayuda, documentación en la aplicación e interfaz en inglés y español |
| 7 | Hecha | Blockchain PoW sobre una red P2P Chord: seis niveles desde el anillo hasta los ataques al consenso |
| 8 | Pendiente | Métricas DIT avanzadas: hilos coloreados por autor, diversidad léxica (*model collapse*), algoritmo de recomendación por *engagement* activable |
| 9 | Opcional | Pocos agentes "ricos" con LLM a través del backend (con caché y límites); calibración de enlaces con Ookla Open Data; serie temporal de Radar |

---

## 14. Fuentes de datos

- Cloudflare Radar — https://radar.cloudflare.com (API bajo licencia CC BY-NC 4.0; documentación en https://developers.cloudflare.com/radar/).
- Ericsson Mobility Report — https://www.ericsson.com/en/reports-and-papers/mobility-report (indicadores concretos y URL en `data/reference/mobile-traffic.json`).
- Normas usadas en el laboratorio IPv6: 3GPP TS 23.501 (arquitectura 5G, S-NSSAI y 5QI), TS 38.413 (NGAP), TS 29.244 (PFCP), TS 29.281 (GTP-U); RFC 8200 (IPv6), RFC 5952 (formato de direcciones), RFC 6437 (flow label), RFC 4594 (clases DiffServ), RFC 8754 y RFC 8986 (SRv6), RFC 9350 (Flex-Algo), RFC 9260 (SCTP), RFC 9000 (QUIC); OpenFlow 1.3 (ONF).
- Sección de blockchain: I. Stoica et al., "Chord: a scalable peer-to-peer lookup service for Internet applications", SIGCOMM 2001; S. El-Ansary et al., "Efficient broadcast in structured P2P networks", IPTPS 2003; S. Nakamoto, "Bitcoin: a peer-to-peer electronic cash system", 2008; I. Eyal y E. G. Sirer, "Majority is not enough: Bitcoin mining is vulnerable", 2014; E. Heilman et al., "Eclipse attacks on Bitcoin's peer-to-peer network", USENIX Security 2015; SEC 2 (secp256k1), RFC 6979 (ECDSA determinista), FIPS 180-4 (SHA-256), RFC 9114 (HTTP/3).
