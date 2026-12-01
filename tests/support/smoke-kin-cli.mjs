// Stand-in for the official CLI's mock protocol used by the smoke runner tests. No network calls.
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const log = process.env.KIN_MOCK;
const [command, verb, path] = process.argv.slice(2);
const record = (method, route, body) => appendFileSync(log, `${JSON.stringify({ method, path: route, body })}\n`);

switch (command) {
  case 'kins':
    record('GET', '/kin/kins');
    console.log('fixture-kin\tFixture');
    break;
  case 'ask':
    record('POST', '/kin/ask');
    console.log(process.env.KIN_MOCK_ASK);
    break;
  case 'files': {
    const file = join(dirname(log), path);
    if (verb === 'put') {
      writeFileSync(file, readFileSync(0));
      record('PUT', `/files/${path}`);
    } else if (verb === 'get') {
      record('GET', `/files/${path}`);
      if (existsSync(file)) process.stdout.write(readFileSync(file));
      else { console.error(`kin: 404 ${path} not found`); process.exitCode = 4; }
    } else throw new Error(`Unexpected files verb in smoke fixture: ${verb}`);
    break;
  }
  case 'end': {
    const failed = verb === '--failed';
    record('POST', `/runs/${process.env.KIN_RUN}:end`, JSON.stringify({ outcome: failed ? 'failed' : 'done', summary: failed ? path : verb }));
    break;
  }
  default:
    throw new Error(`Unexpected command in smoke fixture: ${command}`);
}
