'use strict';

const fs = require('fs');
const path = require('path');

function readJsonIfExists(filePath, fallback) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function appendJsonl(stateDir, name, obj) {
  fs.appendFileSync(path.join(stateDir, name), `${JSON.stringify(obj)}\n`, 'utf8');
}

function dispatchMockKin(args, { stateDir, nowStr }) {
  if (!stateDir) {
    return { status: 2, stdout: '', stderr: 'MOCK_STATE_DIR is required\n' };
  }

  const filesDir = path.join(stateDir, 'files');
  const cmd = args[0];

  function safeResolveStorage(relPath) {
    const clean = path.normalize(String(relPath || '')).replace(/^(\.\.(\/|\\|$))+/, '');
    return path.join(filesDir, clean);
  }

  if (cmd === 'files') {
    const sub = args[1];
    const filePath = args[2];
    if (sub === 'get') {
      const getErrors = readJsonIfExists(path.join(stateDir, 'files-get-error.json'), null);
      if (getErrors && (getErrors[filePath] || getErrors['*'])) {
        const spec = getErrors[filePath] || getErrors['*'];
        const countsPath = path.join(stateDir, 'files-get-counts.json');
        const counts = readJsonIfExists(countsPath, {});
        const callIndex = Number(counts[filePath] || 0);
        counts[filePath] = callIndex + 1;
        fs.writeFileSync(countsPath, JSON.stringify(counts), 'utf8');
        const afterCalls = Number.isInteger(spec.afterCalls) ? spec.afterCalls : 0;
        if (callIndex >= afterCalls) {
          return {
            status: Number.isInteger(spec.status) ? spec.status : 1,
            stdout: '',
            stderr: `${spec.stderr || '500 Internal Server Error'}\n`,
          };
        }
      }
      const target = safeResolveStorage(filePath);
      if (!fs.existsSync(target)) {
        return { status: 1, stdout: '', stderr: `404 Not Found: ${filePath}\n` };
      }
      return { status: 0, stdout: fs.readFileSync(target, 'utf8'), stderr: '' };
    }
    if (sub === 'put') {
      const putErrors = readJsonIfExists(path.join(stateDir, 'files-put-error.json'), null);
      if (putErrors && (putErrors[filePath] || putErrors['*'])) {
        const spec = putErrors[filePath] || putErrors['*'];
        return {
          status: Number.isInteger(spec.status) ? spec.status : 1,
          stdout: '',
          stderr: `${spec.stderr || '500 Write Failed'}\n`,
        };
      }
      const srcPath = args[3];
      const target = safeResolveStorage(filePath);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.copyFileSync(srcPath, target);
      return { status: 0, stdout: '', stderr: '' };
    }
    return { status: 1, stdout: '', stderr: `Unknown files subcommand: ${sub}\n` };
  }

  if (cmd === 'kins') {
    const errPath = path.join(stateDir, 'kins-error.txt');
    if (fs.existsSync(errPath)) {
      return { status: 1, stdout: '', stderr: fs.readFileSync(errPath, 'utf8') };
    }
    const kins = readJsonIfExists(path.join(stateDir, 'kins.json'), []);
    const lines = kins.map((k) => `${k.id}\t${k.name}`);
    return { status: 0, stdout: lines.length ? `${lines.join('\n')}\n` : '', stderr: '' };
  }

  if (cmd === 'ask') {
    let idx = 1;
    let kinId = null;
    if (args[idx] === '--kin') {
      kinId = args[idx + 1] || null;
      idx += 2;
    }
    const prompt = args.slice(idx).join(' ');
    appendJsonl(stateDir, 'calls.jsonl', {
      at: nowStr || null,
      kinId,
      prompt,
    });

    const queuePath = path.join(stateDir, 'ask-queue.json');
    const queue = readJsonIfExists(queuePath, []);
    let response = null;
    if (queue.length > 0) {
      response = queue.shift();
      fs.writeFileSync(queuePath, JSON.stringify(queue, null, 2), 'utf8');
    } else {
      response = readJsonIfExists(path.join(stateDir, 'ask-default.json'), {
        ok: true,
        text: JSON.stringify({
          location: 'in the living room',
          pose: 'sitting on the sofa',
          action: 'reading a book',
          outfit: 'white shirt and blue jeans',
          makeup: '',
          sleeping: false,
          wake_at: '',
        }),
      });
    }

    if (response && response.writeFileDuringAsk && response.writeFileDuringAsk.path) {
      const wf = response.writeFileDuringAsk;
      const target = safeResolveStorage(wf.path);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      const bodyStr = typeof wf.body === 'string' ? wf.body : JSON.stringify(wf.body);
      fs.writeFileSync(target, bodyStr, 'utf8');
    }

    if (response && response.ok === false) {
      const stderrText = typeof response.stderr === 'string'
        ? (response.stderr ? `${response.stderr}\n` : '')
        : 'Mock ask failure\n';
      return {
        status: response.status !== undefined ? response.status : 1,
        stdout: '',
        stderr: stderrText,
        error: typeof response.error === 'string' ? response.error : null,
        signal: typeof response.signal === 'string' ? response.signal : null,
      };
    }

    const outText = typeof response === 'string'
      ? response
      : (response && typeof response.text === 'string' ? response.text : JSON.stringify(response));
    return { status: 0, stdout: outText, stderr: '' };
  }

  if (cmd === 'end') {
    const endErrPath = path.join(stateDir, 'end-error.txt');
    if (fs.existsSync(endErrPath)) {
      return { status: 1, stdout: '', stderr: fs.readFileSync(endErrPath, 'utf8') };
    }
    let failed = false;
    let idx = 1;
    if (args[idx] === '--failed') {
      failed = true;
      idx += 1;
    }
    const message = args.slice(idx).join(' ');
    appendJsonl(stateDir, 'ends.jsonl', { failed, message });
    return { status: 0, stdout: '', stderr: '' };
  }

  return { status: 1, stdout: '', stderr: `Unknown mock kin command: ${cmd}\n` };
}

if (require.main === module) {
  const res = dispatchMockKin(process.argv.slice(2), {
    stateDir: process.env.MOCK_STATE_DIR,
    nowStr: process.env.MOCK_NOW || null,
  });
  if (res.stdout) process.stdout.write(res.stdout);
  if (res.stderr) process.stderr.write(res.stderr);
  process.exit(res.status);
}

module.exports = { dispatchMockKin };
