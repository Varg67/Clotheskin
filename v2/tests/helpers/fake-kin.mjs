#!/usr/bin/env node
// A stand-in for the `kin` command, for what the official mock cannot do: fail, hang and refuse. FAKE_KIN is its folder:
// files/ and fail.json, { "<command>" or "<command> <file>": { stderr, code, times, hang } }.
// `hang` is true, or for how many ms.
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.env.FAKE_KIN;
const args = process.argv.slice(2);
const calls = join(dir, 'calls.jsonl');
appendFileSync(calls, `${JSON.stringify(args)}\n`);
const name = args[0] === 'files' ? args[1] : args[0];
const plans = JSON.parse(readFileSync(join(dir, 'fail.json'), 'utf8'));
const plan = plans[`${name} ${args[2]}`] ?? plans[name];
const seen = readFileSync(calls, 'utf8').trim().split('\n').map((line) => JSON.parse(line)).filter((c) => (c[0] === 'files' ? c[1] : c[0]) === name).length;
if (plan && seen <= (plan.times ?? Infinity)) {
  if (plan.hang) await new Promise((resolve) => { setTimeout(resolve, plan.hang === true ? 60000 : plan.hang); });
  console.error(plan.stderr ?? '');
  process.exit(plan.code);
}
const file = join(dir, 'files', args[2] ?? '');
if (name === 'put') writeFileSync(file, readFileSync(0));
if (name === 'get') {
  if (!existsSync(file)) { console.error('kin: 404 Not found'); process.exit(1); }
  process.stdout.write(readFileSync(file));
}
if (name === 'kins') console.log(JSON.stringify([{ id: 'k1', name: 'PRIVATE name', groups: [] }]));
if (name === 'ask') console.log(process.env.FAKE_ANSWER ?? 'No café, lendo “um livro”.');
