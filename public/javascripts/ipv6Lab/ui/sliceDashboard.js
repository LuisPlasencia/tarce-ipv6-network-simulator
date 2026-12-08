import { toTrafficClass, hasServiceLevelAgreement } from '../catalog/sliceCatalog.js';
import { getSlicePlanView } from '../catalog/slicePlan.js';
import { DECIMAL_SEPARATOR, tr } from '../../i18n/language.js';

const ChartLibrary = globalThis.Chart;
const VISIBLE_SNAPSHOT_COUNT = 60;
const MINIMUM_SHARE_PERCENT = 0;
const MAXIMUM_SHARE_PERCENT = 100;

function formatNumber(value, decimals = 1) {
  return value === null || value === undefined ? '—' : value.toFixed(decimals).replace('.', DECIMAL_SEPARATOR);
}

function createCell(text, className = '') {
  const cell = document.createElement('td');
  cell.textContent = text;
  if (className) {
    cell.className = className;
  }
  return cell;
}

// Slice table (identifiers, marking, reserved share, live KPIs and SLA), per-access SLA matrix and latency chart
export class SliceDashboard {
  constructor({ tableBody, accessMatrixContainer, chartCanvas, onSharesChange }) {
    this.tableBody = tableBody;
    this.accessMatrixContainer = accessMatrixContainer;
    this.onSharesChange = onSharesChange;
    this.rowElementsBySlice = {};
    this.shareInputsBySlice = {};
    this.history = [];
    this.planView = getSlicePlanView(null);
    this.planSignature = '';
    this.chart = new ChartLibrary(chartCanvas, {
      type: 'line',
      data: { labels: [], datasets: [] },
      options: {
        animation: false,
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        scales: {
          x: { title: { display: true, text: tr('Tiempo simulado (s)', 'Simulated time (s)') }, ticks: { maxTicksLimit: 10 } },
          y: { title: { display: true, text: tr('Latencia media (ms)', 'Mean latency (ms)') }, beginAtZero: true, suggestedMax: 60 }
        },
        plugins: {
          legend: { position: 'bottom', labels: { boxWidth: 12, filter: (item) => !item.text.startsWith(tr('Objetivo', 'Target')) } },
          tooltip: { callbacks: { label: (item) => `${item.dataset.label}: ${formatNumber(item.parsed.y)} ms` } }
        }
      }
    });
  }

  // Rebuilds rows and chart series only when the slices themselves change, not on every snapshot
  setSlicePlan(slicePlan) {
    const signature = JSON.stringify(slicePlan);
    if (signature === this.planSignature) {
      return;
    }
    this.planSignature = signature;
    this.planView = getSlicePlanView(slicePlan);
    this.rowElementsBySlice = {};
    this.shareInputsBySlice = {};
    this.tableBody.replaceChildren();
    this.buildTable();
    this.chart.data.datasets = [
      ...this.planView.slices.map((slice) => ({ label: slice.label, data: [], borderColor: slice.color, backgroundColor: slice.color, pointRadius: 0, borderWidth: 2, tension: 0.2 })),
      ...this.planView.slicesWithAgreement.map((slice) => ({
        label: tr(`Objetivo ${slice.label}`, `Target ${slice.label}`),
        data: [],
        borderColor: slice.color,
        borderDash: [5, 5],
        borderWidth: 1,
        pointRadius: 0
      }))
    ];
    this.history = [];
    this.renderChart();
  }

  buildTable() {
    for (const slice of this.planView.slices) {
      const row = document.createElement('tr');
      const nameCell = document.createElement('td');
      nameCell.innerHTML = '<span class="legend-swatch"></span><strong></strong><small></small>';
      nameCell.querySelector('.legend-swatch').style.backgroundColor = slice.color;
      nameCell.querySelector('strong').textContent = ` ${slice.label}`;
      nameCell.querySelector('small').textContent = ` ${slice.name}`;
      const shareCell = document.createElement('td');
      const shareInput = document.createElement('input');
      shareInput.type = 'range';
      shareInput.min = String(MINIMUM_SHARE_PERCENT);
      shareInput.max = String(MAXIMUM_SHARE_PERCENT);
      shareInput.step = '5';
      shareInput.setAttribute('aria-label', tr(`Cuota reservada para ${slice.label}`, `Share reserved for ${slice.label}`));
      const shareOutput = document.createElement('output');
      shareInput.addEventListener('input', () => { shareOutput.textContent = `${shareInput.value} %`; });
      shareInput.addEventListener('change', () => this.onSharesChange(this.getShares()));
      shareCell.className = 'share-cell';
      shareCell.append(shareInput, shareOutput);
      row.append(
        nameCell,
        createCell(`${slice.sst} / ${slice.sliceDifferentiator}`),
        createCell(String(slice.fiveQi)),
        createCell(`${slice.dscpName} (${slice.dscp}) · TC 0x${toTrafficClass(slice.dscp).toString(16).padStart(2, '0')}`),
        shareCell,
        createCell(hasServiceLevelAgreement(slice) ? `≤ ${slice.latencyTargetMs} ms · ≤ ${slice.lossTargetPercent} %` : tr('Sin SLA', 'No SLA'))
      );
      const kpiCells = ['demand', 'throughput', 'latency', 'loss', 'compliance'].map((key) => {
        const cell = createCell('—', 'numeric-cell');
        row.appendChild(cell);
        return [key, cell];
      });
      this.rowElementsBySlice[slice.id] = Object.fromEntries(kpiCells);
      this.shareInputsBySlice[slice.id] = { input: shareInput, output: shareOutput };
      this.tableBody.appendChild(row);
    }
  }

  getShares() {
    return Object.fromEntries(Object.entries(this.shareInputsBySlice).map(([sliceId, { input }]) => [sliceId, Number(input.value)]));
  }

  showSettings(settings) {
    this.setSlicePlan(settings.slicePlan);
    for (const [sliceId, { input, output }] of Object.entries(this.shareInputsBySlice)) {
      input.value = String(settings.sliceSharePercent[sliceId] ?? 0);
      output.textContent = `${input.value} %`;
      input.disabled = settings.slicingMode !== 'slicing';
    }
  }

  update(snapshot, nodesById) {
    this.setSlicePlan(snapshot.settings.slicePlan);
    for (const slice of this.planView.slices) {
      const summary = snapshot.slices[slice.id];
      const cells = this.rowElementsBySlice[slice.id];
      if (!summary) {
        continue;
      }
      cells.demand.textContent = `${formatNumber(summary.demandMbps, 0)} Mbps`;
      cells.throughput.textContent = `${formatNumber(summary.throughputMbps, 0)} Mbps`;
      cells.latency.textContent = `${formatNumber(summary.latencyMs)} ms`;
      cells.loss.textContent = `${formatNumber(summary.lossPercent, 2)} %`;
      const compliance = summary.compliancePercent;
      cells.compliance.textContent = compliance === null ? '—' : `${formatNumber(compliance, 0)} %`;
      cells.compliance.className = `numeric-cell ${compliance === null ? '' : compliance >= 95 ? 'sla-ok' : compliance >= 60 ? 'sla-warning' : 'sla-error'}`;
    }
    this.renderAccessMatrix(snapshot, nodesById);
    const entry = { time: snapshot.time, latencyBySlice: Object.fromEntries(this.planView.slices.map((slice) => [slice.id, snapshot.slices[slice.id] ? snapshot.slices[slice.id].latencyMs : null])) };
    // Changes made while paused refresh the last point instead of adding points at the same time
    const lastEntry = this.history[this.history.length - 1];
    if (lastEntry && lastEntry.time === entry.time) {
      this.history[this.history.length - 1] = entry;
    } else {
      this.history.push(entry);
    }
    this.history = this.history.slice(-VISIBLE_SNAPSHOT_COUNT);
    this.renderChart();
  }

  // Which access networks meet each slice SLA: shows when a target is out of reach because of the technology
  renderAccessMatrix(snapshot, nodesById) {
    const accessIds = [...new Set(snapshot.flows.map((flow) => flow.accessId))];
    const table = document.createElement('table');
    table.className = 'data-table compact-table';
    const header = document.createElement('tr');
    header.append(createCell(tr('Acceso', 'Access')), ...this.planView.slicesWithAgreement.map((slice) => createCell(slice.label)));
    const headerSection = document.createElement('thead');
    headerSection.appendChild(header);
    const body = document.createElement('tbody');
    for (const accessId of accessIds) {
      const row = document.createElement('tr');
      row.appendChild(createCell(nodesById.get(accessId) ? nodesById.get(accessId).label : accessId));
      for (const slice of this.planView.slicesWithAgreement) {
        const flow = snapshot.flows.find((candidate) => candidate.accessId === accessId && candidate.sliceId === slice.id);
        if (!flow) {
          row.appendChild(createCell('—'));
          continue;
        }
        const text = flow.latencyMs === null ? tr('sin ruta', 'no route') : `${flow.meetsServiceLevel ? '✓' : '✗'} ${formatNumber(flow.latencyMs)} ms`;
        row.appendChild(createCell(text, flow.meetsServiceLevel ? 'sla-ok' : 'sla-error'));
      }
      body.appendChild(row);
    }
    table.append(headerSection, body);
    this.accessMatrixContainer.replaceChildren(table);
  }

  renderChart() {
    this.chart.data.labels = this.history.map((entry) => entry.time.toFixed(0));
    this.planView.slices.forEach((slice, sliceIndex) => {
      this.chart.data.datasets[sliceIndex].data = this.history.map((entry) => entry.latencyBySlice[slice.id]);
    });
    this.planView.slicesWithAgreement.forEach((slice, targetIndex) => {
      this.chart.data.datasets[this.planView.slices.length + targetIndex].data = this.history.map(() => slice.latencyTargetMs);
    });
    this.chart.update('none');
  }

  clear() {
    this.history = [];
    this.renderChart();
  }
}
