import { HELP_ENTRIES } from './helpGlossary.js';

function escapeForRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
}

// Finds glossary terms inside a text. Longer spellings are tried first so "GTP-U" wins over a shorter term,
// and a term only matches as a whole word ("INIT" does not match inside "INITIAL")
export class TermMatcher {
  constructor(entries = HELP_ENTRIES) {
    this.entryByTerm = new Map();
    for (const entry of entries) {
      for (const term of entry.terms) {
        this.entryByTerm.set(term, entry);
      }
    }
    const alternatives = [...this.entryByTerm.keys()].sort((first, second) => second.length - first.length).map(escapeForRegex);
    this.pattern = new RegExp(`(?<![\\p{L}\\p{N}_])(${alternatives.join('|')})(?![\\p{L}\\p{N}_])`, 'gu');
  }

  findMatches(text) {
    const matches = [];
    this.pattern.lastIndex = 0;
    let match;
    while ((match = this.pattern.exec(text)) !== null) {
      matches.push({ index: match.index, term: match[0], entry: this.entryByTerm.get(match[0]) });
    }
    return matches;
  }

  getEntryById(entryId) {
    return [...this.entryByTerm.values()].find((entry) => entry.id === entryId) || null;
  }
}
