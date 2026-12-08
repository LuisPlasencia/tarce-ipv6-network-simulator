import { getSlicePlanView } from '../catalog/slicePlan.js';
import { DISCIPLINE_DESCRIPTIONS } from '../inspection/resourceOccupancyView.js';
import { DISCIPLINE_BY_SLICING_MODE } from '../engine/trafficModel.js';
import { formatMbps, formatMs, formatPercent } from './labFormat.js';
import { DECIMAL_SEPARATOR, tr } from '../../i18n/language.js';

const SLA_GOOD_COMPLIANCE = 0.95;

function createSpan(className, text) {
  const span = document.createElement('span');
  span.className = className;
  if (text !== undefined) {
    span.textContent = text;
  }
  return span;
}

function describeTrafficTypes(planView, sliceId) {
  const labels = planView.getTrafficTypes(sliceId).map((trafficType) => trafficType.label.toLowerCase());
  return labels.length ? labels.join(', ') : tr('sin tráfico asignado', 'no traffic assigned');
}

// Meter scaled to the larger of reservation and demand: dashed box = reserved, fill = carried, red = lost
function buildMeter(occupancy, slice) {
  const meter = createSpan('slice-meter');
  meter.style.setProperty('--slice-color', slice.color);
  const scale = Math.max(occupancy.guaranteedMbps || 0, occupancy.demandMbps, 1);
  if (occupancy.guaranteedMbps !== null) {
    const reserved = createSpan('slice-meter-reserved');
    reserved.style.width = `${(occupancy.guaranteedMbps / scale) * 100}%`;
    meter.appendChild(reserved);
  }
  const carried = createSpan('slice-meter-carried');
  carried.style.width = `${(occupancy.carriedMbps / scale) * 100}%`;
  const lost = createSpan('slice-meter-lost');
  lost.style.left = `${(occupancy.carriedMbps / scale) * 100}%`;
  lost.style.width = `${(occupancy.lostMbps / scale) * 100}%`;
  meter.append(carried, lost);
  return meter;
}

function describeUsage(occupancy, focusLabel) {
  if (occupancy.guaranteedMbps === null) {
    return tr(`${focusLabel}: ${formatMbps(occupancy.carriedMbps)}, sin reserva`, `${focusLabel}: ${formatMbps(occupancy.carriedMbps)}, no reservation`);
  }
  const usage = tr(`${focusLabel}: ${formatMbps(occupancy.carriedMbps)} de ${formatMbps(occupancy.guaranteedMbps)} reservados`, `${focusLabel}: ${formatMbps(occupancy.carriedMbps)} of ${formatMbps(occupancy.guaranteedMbps)} reserved`);
  return occupancy.borrowedMbps > 0.5 ? tr(`${usage} (+${formatMbps(occupancy.borrowedMbps)} prestados)`, `${usage} (+${formatMbps(occupancy.borrowedMbps)} borrowed)`) : usage;
}

// One card per slice: its identifiers and configuration, what it occupies on the focused resource and its SLA
export class SliceStrip {
  constructor({ cardsContainer, modeElement, onHighlightChange }) {
    this.cardsContainer = cardsContainer;
    this.modeElement = modeElement;
    this.onHighlightChange = onHighlightChange;
    this.highlightedSliceId = null;
  }

  setHighlightedSlice(sliceId) {
    this.highlightedSliceId = sliceId;
    for (const card of this.cardsContainer.querySelectorAll('.slice-card')) {
      card.setAttribute('aria-pressed', String(card.dataset.sliceId === sliceId));
    }
  }

  update({ snapshot, focusView }) {
    const settings = snapshot.settings;
    const discipline = DISCIPLINE_DESCRIPTIONS[DISCIPLINE_BY_SLICING_MODE[settings.slicingMode]];
    this.modeElement.replaceChildren();
    const modeTitle = document.createElement('strong');
    modeTitle.textContent = tr(`Núcleo: ${discipline.label}. `, `Core: ${discipline.label}. `);
    this.modeElement.append(modeTitle, discipline.explanation);

    const planView = getSlicePlanView(settings.slicePlan);
    this.cardsContainer.replaceChildren(
      ...planView.slices.map((slice) => {
        const sliceSummary = snapshot.slices[slice.id];
        const occupancy = focusView ? focusView.occupancyBySlice[slice.id] : null;
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'slice-card';
        card.dataset.sliceId = slice.id;
        card.style.setProperty('--slice-color', slice.color);
        card.setAttribute('aria-pressed', String(slice.id === this.highlightedSliceId));
        card.title = tr('Resaltar los paquetes y los carriles de esta slice', 'Highlight this slice\'s packets and lanes');
        card.addEventListener('click', () => {
          const nextSliceId = this.highlightedSliceId === slice.id ? null : slice.id;
          this.setHighlightedSlice(nextSliceId);
          this.onHighlightChange(nextSliceId);
        });

        const title = createSpan('slice-card-title');
        title.append(createSpan('legend-swatch'), createSpan('slice-card-name', slice.label), createSpan('slice-card-use', describeTrafficTypes(planView, slice.id)));
        title.querySelector('.legend-swatch').style.backgroundColor = slice.color;
        const identifiers = createSpan('slice-card-ids', `SST ${slice.sst} · 5QI ${slice.fiveQi} · DSCP ${slice.dscpName} (${slice.dscp})`);
        identifiers.title = `S-NSSAI: SST ${slice.sst}, SD ${slice.sliceDifferentiator}`;
        const sla = slice.latencyTargetMs ? `SLA ≤ ${slice.latencyTargetMs} ms, ≤ ${String(slice.lossTargetPercent).replace('.', DECIMAL_SEPARATOR)} %` : tr('sin SLA', 'no SLA');
        const configuration = createSpan('slice-card-config', tr(`Cuota ${settings.sliceSharePercent[slice.id] ?? 0} % · ${sla}`, `Share ${settings.sliceSharePercent[slice.id] ?? 0} % · ${sla}`));
        card.append(title, identifiers, configuration);
        if (occupancy) {
          card.append(buildMeter(occupancy, slice), createSpan('slice-card-usage', describeUsage(occupancy, focusView.shortTitle)));
        }
        if (sliceSummary && sliceSummary.demandMbps > 0) {
          const compliance = sliceSummary.compliancePercent / 100;
          const statusClass = !slice.latencyTargetMs ? '' : compliance >= SLA_GOOD_COMPLIANCE ? 'sla-ok' : compliance > 0.5 ? 'sla-warning' : 'sla-error';
          const statusText = slice.latencyTargetMs
            ? tr(`Toda la red: ${formatMs(sliceSummary.latencyMs)} · cumple SLA ${formatPercent(compliance)}`, `Whole network: ${formatMs(sliceSummary.latencyMs)} · meets SLA ${formatPercent(compliance)}`)
            : tr(`Toda la red: ${formatMs(sliceSummary.latencyMs)} · ${formatMbps(sliceSummary.throughputMbps)}`, `Whole network: ${formatMs(sliceSummary.latencyMs)} · ${formatMbps(sliceSummary.throughputMbps)}`);
          card.append(createSpan(`slice-card-status ${statusClass}`, statusText));
        } else {
          card.append(createSpan('slice-card-status', tr('Sin tráfico ahora', 'No traffic now')));
        }
        return card;
      })
    );
  }
}
