// Measures the same production scope in a committed revision or the current working tree.
// Run npm run tools once, then node scripts/audit-metrics.mjs [ref].
// This reporting tool does not run app code or modify either source tree.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripCommentLines } from './build-screen.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const requireTool = createRequire(new URL('../tools/package.json', import.meta.url));
const { Linter } = requireTool('eslint');
const ts = requireTool('typescript');
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' });
const scope = ['main.js', 'run', 'src'];
const ref = process.argv[2];
const revision = git('rev-parse', '--verify', `${ref || 'HEAD'}^{commit}`).trim();
const read = ref ? (file) => git('show', `${revision}:${file}`) : (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const listed = ref
  ? git('ls-tree', '-rz', '--name-only', revision, '--', ...scope)
  : git('ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', ...scope);
const paths = [...new Set(listed.split('\0').filter((name) => /\.[cm]?js$/.test(name)))].sort();
const sources = new Map(paths.map((file) => [file, read(file)]));

/** Collect executable imports only. JSDoc type imports have no effect on deployment or load order. */
function imports(file, code) {
  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const specs = new Set();
  function visit(node) {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      if (node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) specs.add(node.moduleSpecifier.text);
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const specifier = node.arguments[0];
      if (specifier && ts.isStringLiteral(specifier)) specs.add(specifier.text);
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return [...specs].sort();
}

/** Counts internal reachability even when several modules import the same dependency. */
function reachable(graph, entry) {
  const seen = new Set();
  const visit = (file) => {
    if (seen.has(file)) return;
    seen.add(file);
    for (const target of graph.get(file)) visit(target);
  };
  visit(entry);
  return [...seen].sort();
}

/** Reports each cyclic strongly connected component once, including a self-import. */
function cycles(graph) {
  const closure = new Map([...graph.keys()].map((file) => [file, reachable(graph, file)]));
  const groups = [];
  for (const [file, dependencies] of closure) {
    const group = dependencies.filter((target) => closure.get(target)?.includes(file));
    if (file === group[0] && (group.length > 1 || graph.get(file)?.includes(file))) groups.push(group);
  }
  return groups;
}

function dependencyMetrics() {
  const local = new Map();
  const external = new Map();
  for (const [file, code] of sources) {
    const specifiers = imports(file, code);
    const direct = specifiers.filter((specifier) => specifier.startsWith('.'))
      .map((specifier) => posix.join(posix.dirname(file), specifier));
    const unresolved = direct.filter((target) => !sources.has(target));
    if (unresolved.length) throw new Error(`${file} has unresolved imports: ${unresolved.join(', ')}`);
    local.set(file, direct.sort());
    const other = specifiers.filter((specifier) => !specifier.startsWith('.'));
    if (other.length) external.set(file, other);
  }
  const run = reachable(local, 'main.js');
  const panel = reachable(local, 'src/screen/main.js');
  return {
    localEdges: [...local.values()].reduce((total, dependencies) => total + dependencies.length, 0),
    cycleGroups: cycles(local),
    entryClosures: { run, panel, shared: panel.filter((file) => run.includes(file)) },
    local: Object.fromEntries(local),
    external: Object.fromEntries(external),
  };
}

const physicalLines = (text) => text ? text.split('\n').length - Number(text.endsWith('\n')) : 0;
const nonblank = (text) => text.split('\n').map((line) => line.trim()).filter(Boolean);

function sourceMetrics() {
  const blocks = new Map();
  let lines = 0;
  let codeLines = 0;
  let commentLines = 0;
  let bytes = 0;
  for (const [file, code] of sources) {
    const withoutComments = nonblank(stripCommentLines(code));
    lines += physicalLines(code);
    codeLines += withoutComments.length;
    commentLines += nonblank(code).length - withoutComments.length;
    bytes += Buffer.byteLength(code);
    for (let at = 0; at <= withoutComments.length - 5; at += 1) {
      const block = withoutComments.slice(at, at + 5).join('\n');
      if (!blocks.has(block)) blocks.set(block, new Set());
      blocks.get(block).add(file);
    }
  }
  return {
    modules: sources.size, bytes, lines, codeLines, commentLines, blankLines: lines - codeLines - commentLines,
    exactRepeatedFiveLineWindowsAcrossFiles: [...blocks.values()].filter((files) => files.size > 1).length,
  };
}

function complexityMetrics() {
  const linter = new Linter();
  const config = { languageOptions: { ecmaVersion: 2024, sourceType: 'module' }, rules: { complexity: ['warn', 0] } };
  const units = [...sources].flatMap(([file, code]) => linter.verify(code, config, { filename: file }).map((message) => {
    const match = message.message.match(/^(.*) has a complexity of (\d+)\./);
    if (!match) throw new Error(`${file}:${message.line}: ${message.message}`);
    return { file, line: message.line, name: match[1], value: Number(match[2]) };
  })).sort((a, b) => b.value - a.value);
  return {
    units: units.length,
    mean: Number((units.reduce((sum, unit) => sum + unit.value, 0) / units.length).toFixed(2)),
    maximum: units[0].value,
    mostComplex: units.slice(0, 10),
  };
}

function distributionMetrics() {
  const guide = read('COMO-INSTALAR.md');
  const list = guide.match(/^## Os (\d+) arquivos que o Kindroid usa\r?\n\r?\n```\r?\n([\s\S]*?)\r?\n```/m);
  if (!list) throw new Error('Could not locate the generated install file list');
  const files = list[2].split(/\r?\n/);
  if (files.length !== Number(list[1])) throw new Error('Install file count differs from the guide');
  const bundle = read('screen/app.js');
  return {
    installFiles: files,
    installBytes: files.reduce((bytes, file) => bytes + Buffer.byteLength(read(file)), 0),
    screenBundle: { bytes: Buffer.byteLength(bundle), utf16Units: bundle.length },
  };
}

const main = JSON.parse(read('package.json'));
const tools = JSON.parse(read('tools/package.json'));
const installed = Object.entries(JSON.parse(read('tools/package-lock.json')).packages).filter(([file]) => file);
const licenses = [...new Set(installed.map(([, details]) => details.license || 'unspecified'))].sort();

console.log(JSON.stringify({
  revision,
  scope: ref ? 'committed tree' : 'working tree, including untracked production source',
  appVersion: main.version,
  source: sourceMetrics(),
  graph: dependencyMetrics(),
  cyclomaticComplexity: complexityMetrics(),
  distribution: distributionMetrics(),
  packages: {
    runtime: Object.keys(main.dependencies || {}),
    development: Object.keys(tools.devDependencies || {}).sort(),
    lockedDevelopmentInstallEntries: installed.length,
    developmentLicenseMetadata: licenses,
  },
}, null, 2));
