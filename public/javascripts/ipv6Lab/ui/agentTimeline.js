import { tr } from '../../i18n/language.js';

const STATUS_LABELS = {
  proposed: tr('Decidido · sin aplicar', 'Decided · not applied yet'),
  applied: tr('Aplicado · verificando', 'Applied · verifying'),
  verified: tr('Verificado', 'Verified'),
  'rolled-back': tr('Revertido por guardrail', 'Rolled back by guardrail'),
  'not-improved': tr('Sin mejora', 'No improvement'),
  observing: tr('Observando', 'Observing')
};

function createRow(term, description) {
  const row = document.createElement('div');
  row.className = 'agent-card-row';
  const termElement = document.createElement('dt');
  termElement.textContent = term;
  const descriptionElement = document.createElement('dd');
  descriptionElement.textContent = description;
  row.append(termElement, descriptionElement);
  return row;
}

// Decision cards of the zero-touch loop, newest first: observed → reasoned → acted → result
export class AgentTimeline {
  constructor({ listElement, guardrailsElement }) {
    this.listElement = listElement;
    this.guardrailsElement = guardrailsElement;
  }

  update(agentSnapshot, isZeroTouchEnabled) {
    this.guardrailsElement.textContent = tr(`${isZeroTouchEnabled ? 'Agentes activos.' : 'Agentes desactivados: la red no se reconfigura sola.'} Guardrails: ${agentSnapshot.guardrails}.`, `${isZeroTouchEnabled ? 'Agents active.' : 'Agents off: the network does not reconfigure itself.'} Guardrails: ${agentSnapshot.guardrails}.`);
    if (agentSnapshot.cards.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'panel-hint';
      empty.textContent = tr('Todavía no hay decisiones. Inicia la simulación o provoca congestión.', 'No decisions yet. Start the simulation or cause congestion.');
      this.listElement.replaceChildren(empty);
      return;
    }
    this.listElement.replaceChildren(
      ...[...agentSnapshot.cards].reverse().map((card) => {
        const article = document.createElement('article');
        article.className = `agent-card agent-${card.status}`;
        const header = document.createElement('header');
        header.innerHTML = '<strong></strong><span class="agent-status"></span><time></time>';
        header.querySelector('strong').textContent = card.agentLabel;
        header.querySelector('.agent-status').textContent = STATUS_LABELS[card.status];
        header.querySelector('time').textContent = `${card.time.toFixed(1)} s`;
        const details = document.createElement('dl');
        details.append(createRow(tr('Observó', 'Observed'), card.observation), createRow(tr('Razonó', 'Reasoned'), card.reasoning), createRow(tr('Actuó', 'Acted'), card.action));
        if (card.result) {
          details.appendChild(createRow(tr('Resultado', 'Result'), card.result));
        }
        article.append(header, details);
        return article;
      })
    );
  }
}
