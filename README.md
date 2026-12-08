# TARCE IPv6 Network Simulator

A teaching web application to explore how Internet traffic is changing and how a 5G operator network with IPv6 and network slicing works. It was built for **Emerging Communication Network Technologies and Architectures (TARCE)**, Master's Degree in Telecommunication Engineering, University of Las Palmas de Gran Canaria (ULPGC).

**Live demo:** https://tarce-ipv6-network-simulator.onrender.com
**Author:** Luis Plasencia Pulido

The interface is in **English** (default) and **Spanish**; use the EN/ES switch in the header.

---

## What it does

The application has three parts and an in-app documentation section.

### Dead Internet (`/simulate`)
A discrete-event simulation of a small IP network where humans, classic bots, generative AI agents and IoT sensors share FTTH, 5G, WiFi, LPWAN and data-centre access networks. It studies the *weak* version of the dead Internet theory: how much of the traffic and of the published content stops being human.

- Animated packets coloured by sender over the network graph.
- Live indicators: non-human traffic, video traffic, synthetic posts, bot-to-bot replies and the longest chain without humans.
- Stacked charts by sender or by content, in bytes or in messages.
- Adjustable population, video profile, seed and speed.
- **Network editor** with live validation (addresses, subnets, connectivity, capacity) and JSON import/export of experiments.

### Real Internet (`/data`)
Public measurements of Internet traffic, always shown with their source, unit and limitations.

- **Cloudflare Radar** (through a server-side proxy): humans versus bots, device type, content types, who requests multimedia and AI crawlers by purpose, per country and period.
- **Ericsson Mobility Report** indicators measured in bytes.
- One-click **calibration** of both simulators with those figures.

### IPv6 network and slicing lab (`/slicing`)
An IPv6 operator network with 5G, FTTH, xDSL and WiFi access, taught in six levels that each add one idea:

| Level | Topic | What you can do |
|---|---|---|
| 1 | IPv6 and Hop-by-Hop | Follow a packet hop by hop and inspect every header field and what each router does |
| 2 | Manually configured slicing | Compare FIFO, DiffServ and per-slice reservation; design your own slice plan (S-NSSAI, 5QI, DSCP, share, SLA) and see the router configuration it needs |
| 3 | SCTP | Open a gNB ↔ AMF association, send NGAP messages over several streams, lose packets and cut the primary path (multihoming and failover) |
| 4 | SDN, slicing and containers | Watch the control plane (OpenFlow, NGAP, PFCP, gNMI) and a Kubernetes-like cluster running network functions on the routers |
| 5 | Programmable containers | Deploy with a form, with YAML manifests or with your own "if metric exceeds threshold, then act" rules |
| 6 | Zero-touch agents | The full network with configurable agents that observe, reason, act and verify under guardrails, plus a SCTP/TCP/QUIC/UDP transport comparison |

Other features: freeze the view and click any packet, per-slice lanes on the links, link failures, traffic scenarios, full-screen mode and a network editor for the lab.

### Help and documentation
- **Show help** checkbox: underlines acronyms and technical terms everywhere and explains them on hover or tap, including the nodes and containers drawn on the graph.
- **Documentation** page (`/documentation`): the project report and a guide to every technology concept in the simulator, readable in the browser or downloadable as PDF and Word, in English and Spanish.

---

## Tech stack

- **Server:** Node.js + Express 4, EJS views, CommonJS.
- **Client:** native ES modules with no build step; Cytoscape.js for the graph, Chart.js for charts and Canvas 2D for packet animation.
- **Simulation:** engines run in Web Workers and do not touch the DOM, so they can also be run and tested from Node.
- **Languages:** English and Spanish, chosen with a cookie read by both the server and the browser modules.
- **Hosting:** Render.

---

## Running it locally

Requirements: Node.js 18 or later.

```bash
git clone https://github.com/LuisPlasencia/tarce-ipv6-network-simulator.git
cd tarce-ipv6-network-simulator
npm install
npm start        # http://localhost:5000
```

The Real Internet page needs a Cloudflare API token created from the **"Read Cloudflare Radar data"** template. Put it in a `.env` file in the project root (it is ignored by git) or in your environment:

```
CLOUDFLARE_API_TOKEN=your-token
```

Without a token the rest of the application works, and `/data` still shows the Ericsson figures and explains what is missing.

| Variable | Required | Purpose |
|---|---|---|
| `CLOUDFLARE_API_TOKEN` | Only for `/data` | Cloudflare Radar API token |
| `PORT` | No | HTTP port (default 5000) |
| `RADAR_API_BASE_URL` | No | Alternative Radar base URL, for testing against a fake API |

---

## Project structure

```
app.js, bin/www          Express app and server start-up
routes/                  Pages, JSON API and Radar proxy
services/                Radar client and cache, data repositories, language middleware
views/                   EJS templates
data/                    Sample networks, reference data and English translations of the samples
public/javascripts/      Client modules: pages, simulators, lab, editor, help, i18n
public/docs/             Project report and concepts guide (PDF and Word, EN and ES)
docs/                    Programmer guide (English and Spanish)
```

---

## Documentation

- [Programmer guide](docs/programmerGuide.md) — architecture, data formats, internal flows and how to extend the project.
- [Guía del programador](docs/guiaDeProgramador.md) — the same guide in Spanish.
- Project report and concepts guide: in the app at `/documentation`, or in `public/docs/`.

---

## A note on the models

The simulators **demonstrate mechanisms, not real prevalences**. Dead Internet is an abstract layer-3 model; the IPv6 lab uses a fluid per-slice queueing model with tracer packets, and its control messages and zero-touch agents are explicit, reproducible rules rather than real network software or language models. Cloudflare Radar counts HTTP requests on its own network and Ericsson measures bytes in mobile networks; neither measures the whole Internet.

---

## Data sources

- [Cloudflare Radar](https://radar.cloudflare.com) — API data under the CC BY-NC 4.0 licence.
- [Ericsson Mobility Report](https://www.ericsson.com/en/reports-and-papers/mobility-report).
