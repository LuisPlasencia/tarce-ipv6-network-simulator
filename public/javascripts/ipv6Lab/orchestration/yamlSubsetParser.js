import { tr } from '../../i18n/language.js';

// Small YAML reader for Kubernetes manifests: block mappings and sequences, plain or quoted scalars, comments and
// several documents separated by "---". Anchors, flow collections and multi-line strings are not supported.
export class YamlSyntaxError extends Error {
  constructor(message, lineNumber) {
    super(tr(`Línea ${lineNumber}: ${message}`, `Line ${lineNumber}: ${message}`));
    this.lineNumber = lineNumber;
  }
}

const LINE_NUMBERS = Symbol('lineNumbers');

export function getLineNumber(collection, key) {
  const lineNumbers = collection && collection[LINE_NUMBERS];
  return lineNumbers ? lineNumbers[key] ?? lineNumbers.self : null;
}

function rememberLine(collection, key, lineNumber) {
  if (!collection[LINE_NUMBERS]) {
    Object.defineProperty(collection, LINE_NUMBERS, { value: { self: lineNumber }, enumerable: false });
  }
  collection[LINE_NUMBERS][key] = lineNumber;
}

function stripComment(text) {
  let quote = null;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quote) {
      if (character === quote) {
        quote = null;
      }
    } else if (character === '"' || character === "'") {
      quote = character;
    } else if (character === '#' && (index === 0 || /\s/.test(text[index - 1]))) {
      return text.slice(0, index);
    }
  }
  return text;
}

function parseScalar(rawText, lineNumber) {
  const text = rawText.trim();
  if (text.startsWith('"') || text.startsWith("'")) {
    const quote = text[0];
    if (text.length < 2 || !text.endsWith(quote)) {
      throw new YamlSyntaxError(tr('falta cerrar las comillas.', 'a closing quote is missing.'), lineNumber);
    }
    return text.slice(1, -1);
  }
  if (text.startsWith('[') || text.startsWith('{') || text.startsWith('&') || text.startsWith('*') || text === '|' || text === '>') {
    throw new YamlSyntaxError(tr(`este editor no admite «${text[0]}» (usa listas con guiones y claves en líneas separadas).`, `this editor does not accept “${text[0]}” (use hyphen lists and keys on separate lines).`), lineNumber);
  }
  if (text === '' || text === '~' || text === 'null') {
    return null;
  }
  if (text === 'true' || text === 'false') {
    return text === 'true';
  }
  if (/^-?\d+(\.\d+)?$/.test(text)) {
    return Number(text);
  }
  return text;
}

function findKeySeparator(text) {
  let quote = null;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quote) {
      if (character === quote) {
        quote = null;
      }
    } else if (character === '"' || character === "'") {
      quote = character;
    } else if (character === ':' && (index === text.length - 1 || text[index + 1] === ' ')) {
      return index;
    }
  }
  return -1;
}

function tokenize(documentLines) {
  return documentLines
    .map(({ text, lineNumber }) => {
      if (text.includes('\t')) {
        throw new YamlSyntaxError(tr('usa espacios para sangrar, no tabuladores.', 'indent with spaces, not tabs.'), lineNumber);
      }
      const withoutComment = stripComment(text).replace(/\s+$/, '');
      const content = withoutComment.trimStart();
      return { indent: withoutComment.length - content.length, content, lineNumber };
    })
    .filter((line) => line.content !== '');
}

class BlockParser {
  constructor(lines) {
    this.lines = lines;
    this.position = 0;
  }

  peek() {
    return this.lines[this.position];
  }

  parseBlock(indent) {
    const line = this.peek();
    if (line.content === '-' || line.content.startsWith('- ')) {
      return this.parseSequence(indent);
    }
    return this.parseMapping(indent);
  }

  parseSequence(indent) {
    const sequence = [];
    while (this.peek() && this.peek().indent === indent && (this.peek().content === '-' || this.peek().content.startsWith('- '))) {
      const line = this.peek();
      rememberLine(sequence, sequence.length, line.lineNumber);
      const itemText = line.content.slice(1).trimStart();
      if (itemText === '') {
        this.position += 1;
        const next = this.peek();
        sequence.push(next && next.indent > indent ? this.parseBlock(next.indent) : null);
      } else if (findKeySeparator(itemText) !== -1) {
        // "- key: value" opens a mapping whose keys are aligned with "key"
        const itemIndent = indent + (line.content.length - itemText.length);
        this.lines[this.position] = { indent: itemIndent, content: itemText, lineNumber: line.lineNumber };
        sequence.push(this.parseMapping(itemIndent));
      } else {
        sequence.push(parseScalar(itemText, line.lineNumber));
        this.position += 1;
      }
    }
    return sequence;
  }

  parseMapping(indent) {
    const mapping = {};
    while (this.peek() && this.peek().indent === indent) {
      const line = this.peek();
      if (line.content.startsWith('- ')) {
        throw new YamlSyntaxError(tr('aparece un elemento de lista donde se esperaba una clave.', 'a list item appears where a key was expected.'), line.lineNumber);
      }
      const separatorIndex = findKeySeparator(line.content);
      if (separatorIndex === -1) {
        throw new YamlSyntaxError(tr(`falta «:» después de la clave en «${line.content}».`, `“:” is missing after the key in “${line.content}”.`), line.lineNumber);
      }
      const key = String(parseScalar(line.content.slice(0, separatorIndex), line.lineNumber));
      if (Object.prototype.hasOwnProperty.call(mapping, key)) {
        throw new YamlSyntaxError(tr(`la clave «${key}» está repetida.`, `the key “${key}” is repeated.`), line.lineNumber);
      }
      const valueText = line.content.slice(separatorIndex + 1);
      rememberLine(mapping, key, line.lineNumber);
      this.position += 1;
      if (valueText.trim() !== '') {
        mapping[key] = parseScalar(valueText, line.lineNumber);
        continue;
      }
      const next = this.peek();
      const isNestedBlock = next && (next.indent > indent || (next.indent === indent && next.content.startsWith('- ')));
      mapping[key] = isNestedBlock ? this.parseBlock(next.indent) : null;
    }
    const line = this.peek();
    if (line && line.indent > indent) {
      throw new YamlSyntaxError(tr('la sangría no cuadra con la de las líneas anteriores.', 'the indentation does not match the previous lines.'), line.lineNumber);
    }
    return mapping;
  }
}

// Returns one entry per document: { value, startLine }
export function parseYamlDocuments(text) {
  const documents = [];
  let currentLines = [];
  const flush = () => {
    const lines = tokenize(currentLines);
    if (lines.length > 0) {
      const parser = new BlockParser(lines);
      if (lines[0].indent !== 0) {
        throw new YamlSyntaxError(tr('el documento no debe empezar sangrado.', 'the document must not start indented.'), lines[0].lineNumber);
      }
      const value = parser.parseBlock(0);
      if (parser.peek()) {
        throw new YamlSyntaxError(tr('la sangría no cuadra con la de las líneas anteriores.', 'the indentation does not match the previous lines.'), parser.peek().lineNumber);
      }
      documents.push({ value, startLine: lines[0].lineNumber });
    }
  };
  text.split(/\r?\n/).forEach((lineText, index) => {
    if (/^---\s*$/.test(lineText)) {
      flush();
      currentLines = [];
      return;
    }
    currentLines.push({ text: lineText, lineNumber: index + 1 });
  });
  flush();
  return documents;
}
