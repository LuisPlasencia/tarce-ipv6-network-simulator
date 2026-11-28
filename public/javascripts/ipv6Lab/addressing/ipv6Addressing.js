const GROUP_COUNT = 8;
const GROUP_PATTERN = /^[0-9a-f]{1,4}$/i;
const ADDRESS_BITS = 128n;
const MINIMUM_PREFIX_LENGTH = 16;
const MAXIMUM_PREFIX_LENGTH = 64;
const FLOW_LABEL_MODULUS = 0x100000;

// Expands an IPv6 address written with "::" into its eight 16-bit groups; returns null when it is not valid
export function parseIpv6Address(address) {
  if (typeof address !== 'string' || address.length === 0) {
    return null;
  }
  const doubleColonParts = address.toLowerCase().split('::');
  if (doubleColonParts.length > 2) {
    return null;
  }
  const headGroups = doubleColonParts[0] ? doubleColonParts[0].split(':') : [];
  const tailGroups = doubleColonParts.length === 2 && doubleColonParts[1] ? doubleColonParts[1].split(':') : [];
  const missingGroupCount = GROUP_COUNT - headGroups.length - tailGroups.length;
  if ((doubleColonParts.length === 1 && missingGroupCount !== 0) || (doubleColonParts.length === 2 && missingGroupCount < 1)) {
    return null;
  }
  const groups = [...headGroups, ...Array(doubleColonParts.length === 2 ? missingGroupCount : 0).fill('0'), ...tailGroups];
  if (!groups.every((group) => GROUP_PATTERN.test(group))) {
    return null;
  }
  return groups.map((group) => parseInt(group, 16));
}

export function isValidIpv6Address(address) {
  return parseIpv6Address(address) !== null;
}

function groupsToBigInt(groups) {
  return groups.reduce((value, group) => (value << 16n) | BigInt(group), 0n);
}

function bigIntToGroups(value) {
  const groups = [];
  for (let groupIndex = GROUP_COUNT - 1; groupIndex >= 0; groupIndex--) {
    groups[groupIndex] = Number(value & 0xffffn);
    value >>= 16n;
  }
  return groups;
}

// Canonical text form (RFC 5952): lower case and the longest run of zero groups replaced by "::"
export function formatIpv6Groups(groups) {
  let bestRunStart = -1;
  let bestRunLength = 0;
  for (let groupIndex = 0; groupIndex < GROUP_COUNT; ) {
    if (groups[groupIndex] !== 0) {
      groupIndex += 1;
      continue;
    }
    const runStart = groupIndex;
    while (groupIndex < GROUP_COUNT && groups[groupIndex] === 0) {
      groupIndex += 1;
    }
    if (groupIndex - runStart > bestRunLength) {
      bestRunStart = runStart;
      bestRunLength = groupIndex - runStart;
    }
  }
  const hexGroups = groups.map((group) => group.toString(16));
  if (bestRunLength < 2) {
    return hexGroups.join(':');
  }
  const head = hexGroups.slice(0, bestRunStart).join(':');
  const tail = hexGroups.slice(bestRunStart + bestRunLength).join(':');
  return `${head}::${tail}`;
}

export function parseIpv6Prefix(prefix) {
  if (typeof prefix !== 'string' || !prefix.includes('/')) {
    return null;
  }
  const [addressText, prefixLengthText] = prefix.split('/');
  const groups = parseIpv6Address(addressText);
  const prefixLength = Number(prefixLengthText);
  if (!groups || !Number.isInteger(prefixLength) || prefixLength < MINIMUM_PREFIX_LENGTH || prefixLength > MAXIMUM_PREFIX_LENGTH) {
    return null;
  }
  const hostBits = ADDRESS_BITS - BigInt(prefixLength);
  const value = groupsToBigInt(groups);
  return { networkValue: (value >> hostBits) << hostBits, prefixLength, hasHostBitsSet: (value & ((1n << hostBits) - 1n)) !== 0n };
}

export function isValidIpv6Prefix(prefix) {
  const parsedPrefix = parseIpv6Prefix(prefix);
  return parsedPrefix !== null && !parsedPrefix.hasHostBitsSet;
}

function getPrefixRange(parsedPrefix) {
  const size = 1n << (ADDRESS_BITS - BigInt(parsedPrefix.prefixLength));
  return { start: parsedPrefix.networkValue, end: parsedPrefix.networkValue + size - 1n };
}

export function ipv6PrefixesOverlap(firstPrefix, secondPrefix) {
  const firstRange = getPrefixRange(parseIpv6Prefix(firstPrefix));
  const secondRange = getPrefixRange(parseIpv6Prefix(secondPrefix));
  return firstRange.start <= secondRange.end && secondRange.start <= firstRange.end;
}

export function isIpv6AddressInPrefix(address, prefix) {
  const range = getPrefixRange(parseIpv6Prefix(prefix));
  const value = groupsToBigInt(parseIpv6Address(address));
  return value >= range.start && value <= range.end;
}

// Address inside a prefix with the given interface identifier (for example ::1 for the gateway)
export function buildAddressInPrefix(prefix, interfaceIdentifier) {
  const parsedPrefix = parseIpv6Prefix(prefix);
  return formatIpv6Groups(bigIntToGroups(parsedPrefix.networkValue + BigInt(interfaceIdentifier)));
}

// Deterministic 20-bit Flow Label per flow (RFC 6437 recommends a hash of the flow identifiers)
export function computeFlowLabel(flowKey) {
  let hash = 2166136261;
  for (const character of flowKey) {
    hash = Math.imul(hash ^ character.charCodeAt(0), 16777619) >>> 0;
  }
  return hash % FLOW_LABEL_MODULUS;
}

export function formatFlowLabel(flowLabel) {
  return `0x${flowLabel.toString(16).padStart(5, '0')}`;
}
