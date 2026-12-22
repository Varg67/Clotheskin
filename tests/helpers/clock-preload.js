'use strict';

// Preload via `node -r tests/helpers/clock-preload.js main.js` to pin current time
// while keeping Date parsing, UTC arithmetic, and `instanceof Date` intact.

const rawNow = process.env.MOCK_NOW;
if (rawNow !== undefined && rawNow !== '') {
  const RealDate = globalThis.Date;
  const parsed = /^\d+$/.test(rawNow) ? Number(rawNow) : RealDate.parse(rawNow);
  if (Number.isNaN(parsed)) {
    throw new Error(`Invalid MOCK_NOW value: ${rawNow}`);
  }
  const fixedMs = parsed;

  function MockDate(...args) {
    if (!new.target) {
      return new RealDate(fixedMs).toString();
    }
    if (args.length === 0) {
      return new RealDate(fixedMs);
    }
    return new RealDate(...args);
  }

  MockDate.prototype = RealDate.prototype;
  Object.setPrototypeOf(MockDate, RealDate);
  MockDate.now = () => fixedMs;
  MockDate.parse = (value) => RealDate.parse(value);
  MockDate.UTC = (...args) => RealDate.UTC(...args);

  globalThis.Date = MockDate;
}
