// Standard DiffServ code points: DF (RFC 2474), class selectors CSx, assured forwarding AFxy (RFC 2597),
// VOICE-ADMIT (RFC 5865) and expedited forwarding EF (RFC 3246)
const DSCP_NAMES = {
  0: 'DF',
  8: 'CS1',
  10: 'AF11',
  12: 'AF12',
  14: 'AF13',
  16: 'CS2',
  18: 'AF21',
  20: 'AF22',
  22: 'AF23',
  24: 'CS3',
  26: 'AF31',
  28: 'AF32',
  30: 'AF33',
  32: 'CS4',
  34: 'AF41',
  36: 'AF42',
  38: 'AF43',
  40: 'CS5',
  44: 'VOICE-ADMIT',
  46: 'EF',
  48: 'CS6',
  56: 'CS7'
};

export const MAXIMUM_DSCP = 63;

export const NAMED_DSCP_VALUES = Object.keys(DSCP_NAMES).map(Number);

export function describeDscp(dscp) {
  return DSCP_NAMES[dscp] || `DSCP ${dscp}`;
}
