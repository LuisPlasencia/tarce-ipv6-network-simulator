import { LAB_LEVELS } from '../levels/labLevels.js';
import { tr } from '../../i18n/language.js';

function createElement(tagName, className, text) {
  const element = document.createElement(tagName);
  if (className) {
    element.className = className;
  }
  if (text !== undefined) {
    element.textContent = text;
  }
  return element;
}

// Stepper with the levels and the lesson of the current one (summary, key ideas and things to try).
// The blockchain page passes its own levels; the IPv6 lab uses the default ones
export class LevelNavigator {
  constructor({ stepperElement, lessonElement, onLevelRequested, levels = LAB_LEVELS }) {
    this.stepperElement = stepperElement;
    this.lessonElement = lessonElement;
    this.buttonsByLevelId = {};
    for (const level of levels) {
      const button = createElement('button', 'level-step');
      button.type = 'button';
      button.append(createElement('span', 'level-step-number', String(level.number)), createElement('span', 'level-step-title', level.title));
      button.addEventListener('click', () => onLevelRequested(level.id));
      this.buttonsByLevelId[level.id] = button;
      stepperElement.appendChild(button);
    }
  }

  show(level) {
    for (const [levelId, button] of Object.entries(this.buttonsByLevelId)) {
      const isCurrent = levelId === level.id;
      button.classList.toggle('is-current', isCurrent);
      if (isCurrent) {
        button.setAttribute('aria-current', 'step');
      } else {
        button.removeAttribute('aria-current');
      }
    }
    const heading = createElement('h2', 'lesson-title', tr(`Nivel ${level.number} · ${level.title}`, `Level ${level.number} · ${level.title}`));
    const summary = createElement('p', 'lesson-summary', level.lesson.summary);
    const concepts = createElement('details', 'lesson-block');
    concepts.open = true;
    concepts.appendChild(createElement('summary', '', tr('Ideas clave', 'Key ideas')));
    const conceptList = createElement('ul', 'lesson-list');
    conceptList.append(...level.lesson.concepts.map((concept) => createElement('li', '', concept)));
    concepts.appendChild(conceptList);
    const steps = createElement('details', 'lesson-block');
    steps.open = true;
    steps.appendChild(createElement('summary', '', tr('Prueba esto', 'Try this')));
    const stepList = createElement('ol', 'lesson-steps');
    stepList.append(
      ...level.lesson.steps.map((step) => {
        const item = createElement('li');
        const label = createElement('label');
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        label.append(checkbox, ` ${step}`);
        item.appendChild(label);
        return item;
      })
    );
    steps.appendChild(stepList);
    const columns = createElement('div', 'lesson-columns');
    columns.append(concepts, steps);
    this.lessonElement.replaceChildren(heading, summary, columns);
  }
}
