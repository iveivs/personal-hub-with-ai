// The same narrow schema is used at the private sender and at the Site.
export function validPair(pair) {
  return pair !== null && typeof pair === 'object' && !Array.isArray(pair) &&
    Object.keys(pair).sort().join(',') === 'access,bearer' &&
    typeof pair.access === 'string' && /^[A-Za-z0-9_-]{43}$/.test(pair.access) &&
    typeof pair.bearer === 'string' &&
    /^phai_test\.[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\.[A-Za-z0-9_-]{43}$/.test(pair.bearer) &&
    pair.bearer.split('.')[2] !== pair.access
}
export const slot='PH26_CALENDAR_PAIR'
