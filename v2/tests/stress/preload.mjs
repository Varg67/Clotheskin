// Loaded before the app and before `kin` in every run of the battery that uses the official command.
// It makes it impossible to reach anything but this computer, whatever address they are given. It can also move the clock
// (STRESS_SHIFT_MS) and, for the app alone, begin late (STRESS_START_MS) and tell the memory it took (STRESS_REPORT, a file).
import { writeFileSync } from 'node:fs';
import { Socket } from 'node:net';
import { basename } from 'node:path';

const HOST = '127.0.0.1';
const { connect } = Socket.prototype;

Socket.prototype.connect = function connectHere(...args) {
  const [options] = Array.isArray(args[0]) ? args[0] : args; // node gives its own calls as one list
  const host = typeof options === 'object' ? options.host : args[1];
  if (host !== HOST) throw new Error(`the battery reaches nothing but ${HOST}`);
  return connect.apply(this, args);
};

const shiftMs = Number(process.env.STRESS_SHIFT_MS ?? 0);
if (shiftMs) {
  const RealDate = Date;
  globalThis.Date = class extends RealDate {
    constructor(...args) { super(...(args.length ? args : [RealDate.now() + shiftMs])); }

    static now() { return RealDate.now() + shiftMs; }
  };
}

if (basename(process.argv[1] ?? '') === 'main.js') {
  const { STRESS_START_MS: startMs, STRESS_REPORT: report } = process.env;
  if (Number(startMs) > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, Number(startMs));
  if (report) process.on('exit', () => writeFileSync(report, String(process.resourceUsage().maxRSS)));
}
