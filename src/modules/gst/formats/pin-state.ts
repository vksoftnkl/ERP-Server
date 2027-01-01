/**
 * The first digits of the PIN codes of each GST state code. India Post gives a state its own leading
 * digits; a few border areas share one, so a prefix may stand under two states. Kept wide on
 * purpose: this only finds the plain mistake (a Tamil Nadu PIN under Kerala) before the portal does.
 * A state not listed (96 other countries, 97 other territory) is not checked.
 */
const PIN_PREFIXES: Readonly<Record<string, readonly string[]>> = {
  '01': ['18', '19'],
  '02': ['17'],
  '03': ['14', '15', '16'],
  '04': ['14', '16'],
  '05': ['24', '26'],
  '06': ['12', '13'],
  '07': ['11'],
  '08': ['30', '31', '32', '33', '34'],
  '09': ['20', '21', '22', '23', '24', '25', '26', '27', '28'],
  '10': ['80', '81', '82', '84', '85'],
  '11': ['737'],
  '12': ['790', '791', '792'],
  '13': ['797', '798'],
  '14': ['795'],
  '15': ['796'],
  '16': ['799'],
  '17': ['793', '794'],
  '18': ['78'],
  '19': ['70', '71', '72', '73', '74'],
  '20': ['81', '82', '83'],
  '21': ['75', '76', '77'],
  '22': ['49'],
  '23': ['45', '46', '47', '48'],
  '24': ['36', '37', '38', '39'],
  '25': ['36', '39'],
  '26': ['36', '39'],
  '27': ['40', '41', '42', '43', '44'],
  '29': ['53', '56', '57', '58', '59'],
  '30': ['403'],
  '31': ['682'],
  '32': ['67', '68', '69'],
  '33': ['60', '61', '62', '63', '64'],
  '34': ['533', '605', '607', '609', '673'],
  '35': ['744'],
  '36': ['50'],
  '37': ['50', '51', '52', '53'],
  '38': ['19'],
};

export function pinShapeOk(pin: string): boolean {
  return /^[1-9]\d{5}$/.test(pin);
}

export function pinInState(pin: string, stateCode: string): boolean {
  const prefixes = PIN_PREFIXES[stateCode];
  return !prefixes || prefixes.some((p) => pin.startsWith(p));
}
