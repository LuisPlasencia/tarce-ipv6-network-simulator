const STATUS_LABELS = {
  applied: 'Aplicado · verificando',
  verified: 'Verificado',
  'rolled-back': 'Revertido por guardrail',
  'not-improved': 'Sin mejora',
  observing: 'Observando'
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
    this.guardrailsElement.textContent = `${isZeroTouchEnabled ? 'Agentes activos.' : 'Agentes desactivados: la red no se reconfigura sola.'} Guardrails: ${agentSnapshot.guardrails}.`;
    if (agentSnapshot.cards.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'panel-hint';
      empty.textContent = 'Todavía no hay decisiones. Inicia la simulación o provoca congestión.';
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
        details.append(createRow('Observó', card.observation), createRow('Razonó', card.reasoning), createRow('Actuó', card.action));
        if (card.result) {
          details.appendChild(createRow('Resultado', card.result));
        }
        article.append(header, details);
        return article;
      })
    );
  }
}
