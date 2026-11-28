import { isValidIpv6Address, isValidIpv6Prefix, ipv6PrefixesOverlap } from './ipv6Addressing.js';

const MAXIMUM_SEQUENCE = 255;

// Address plan of the lab (2001:db8::/32 is the documentation prefix, RFC 3849):
// router loopbacks 2001:db8::N, access networks 2001:db8:aN::/48, data networks 2001:db8:dN::/48, SRv6 locators fc00:0:N::/48
function findFreeSequence(isTaken) {
  for (let sequence = 1; sequence <= MAXIMUM_SEQUENCE; sequence++) {
    if (!isTaken(sequence)) {
      return sequence;
    }
  }
  return null;
}

function collectValues(definition, propertyName, isValid) {
  return definition.nodes.map((node) => node[propertyName]).filter(isValid);
}

function suggestFreePrefix(definition, buildPrefix) {
  const usedPrefixes = collectValues(definition, 'prefix', isValidIpv6Prefix);
  const sequence = findFreeSequence((candidate) =>
    usedPrefixes.some((usedPrefix) => ipv6PrefixesOverlap(usedPrefix, buildPrefix(candidate)))
  );
  return sequence === null ? '' : buildPrefix(sequence);
}

export function suggestRouterLoopback(definition) {
  const usedAddresses = new Set(collectValues(definition, 'loopback', isValidIpv6Address));
  const sequence = findFreeSequence((candidate) => usedAddresses.has(`2001:db8::${candidate.toString(16)}`));
  return sequence === null ? '' : `2001:db8::${sequence.toString(16)}`;
}

export function suggestSrv6Locator(definition) {
  const usedLocators = collectValues(definition, 'srv6Locator', isValidIpv6Prefix);
  const sequence = findFreeSequence((candidate) => usedLocators.includes(`fc00:0:${candidate.toString(16)}::/48`));
  return sequence === null ? '' : `fc00:0:${sequence.toString(16)}::/48`;
}

export function suggestAccessPrefix(definition) {
  return suggestFreePrefix(definition, (sequence) => `2001:db8:a${sequence.toString(16)}::/48`);
}

export function suggestDataNetworkPrefix(definition) {
  return suggestFreePrefix(definition, (sequence) => `2001:db8:d${sequence.toString(16)}::/48`);
}
