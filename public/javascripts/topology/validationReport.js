export class ValidationReport {
  constructor() {
    this.errors = [];
    this.warnings = [];
  }

  addError(message, elementId = null) {
    this.errors.push({ message, elementId });
  }

  addWarning(message, elementId = null) {
    this.warnings.push({ message, elementId });
  }

  isValid() {
    return this.errors.length === 0;
  }
}

export function describeNode(node) {
  return node.label && node.label !== node.id ? `"${node.label}" (${node.id})` : `"${node.id}"`;
}
