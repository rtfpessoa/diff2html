import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = fileURLToPath(new URL('..', import.meta.url));
const tsNode = join(root, 'node_modules', '.bin', 'ts-node');
const hogan = createRequire(join(root, 'package.json'))('@profoundlogic/hogan');

function setup(t) {
  const directory = mkdtempSync(join(tmpdir(), 'diff2html-hulk-'));
  t.after(() => rmSync(directory, { recursive: true }));
  writeFileSync(join(directory, 'greeting.mustache'), 'Hello {{name}}!\n');
  writeFileSync(join(directory, 'blank.mustache'), '  \n');
  return directory;
}

function hulk(directory, ...args) {
  return execFileSync(tsNode, [join(root, 'scripts', 'hulk.ts'), ...args, join(directory, '*.mustache')], {
    cwd: root,
    encoding: 'utf8',
  });
}

function runNode(code) {
  const module = { exports: {} };
  const context = vm.createContext({ module, require: () => hogan });
  context.global = context;
  vm.runInContext(code, context);
  return module.exports;
}

function runAmd(code) {
  const modules = [];
  const define = (...args) => {
    const factory = args.pop();
    const dependencies = args.pop();
    modules.push({ name: args.pop(), dependencies, template: factory(hogan) });
  };
  vm.runInNewContext(code, { define });
  return modules;
}

test('node wrapper exports every non-empty template', t => {
  const directory = setup(t);
  const templates = runNode(hulk(directory, '--wrapper', 'node'));
  assert.deepEqual(Object.keys(templates), ['greeting']);
  assert.equal(templates.greeting.render({ name: 'node' }), 'Hello node!');
});

test('node wrapper writes one module per template to the output directory', t => {
  const directory = setup(t);
  const output = join(directory, 'out');
  assert.equal(hulk(directory, '--wrapper', 'node', '--outputdir', output), '');
  assert.deepEqual(readdirSync(output), ['greeting.js']);
  const template = runNode(readFileSync(join(output, 'greeting.js'), 'utf8'));
  assert.equal(template.render({ name: 'file' }), 'Hello file!');
});

test('amd wrapper defines named modules', t => {
  const directory = setup(t);
  const [module, ...rest] = runAmd(hulk(directory, '--wrapper', 'amd'));
  assert.equal(rest.length, 0);
  assert.equal(module.name, join(directory, 'greeting'));
  assert.deepEqual([...module.dependencies], ['@profoundlogic/hogan']);
  assert.equal(module.template.render({ name: 'amd' }), 'Hello amd!');
});

test('amd wrapper writes anonymous modules to the output directory', t => {
  const directory = setup(t);
  const output = join(directory, 'out');
  hulk(directory, '--wrapper', 'amd', '-o', output);
  const [module] = runAmd(readFileSync(join(output, 'greeting.js'), 'utf8'));
  assert.equal(module.name, undefined);
  assert.equal(module.template.render({ name: 'anon' }), 'Hello anon!');
});

test('default wrapper assigns templates to the named variable', t => {
  const directory = setup(t);
  const context = vm.createContext({ Hogan: hogan });
  vm.runInContext(hulk(directory, '--variable', 'tpl'), context);
  assert.equal(context.tpl.greeting.render({ name: 'var' }), 'Hello var!');
});

test('namespace is escaped in generated property names', t => {
  const directory = setup(t);
  const templates = runNode(hulk(directory, '--wrapper', 'node', '--namespace', 'ns"\\'));
  assert.deepEqual(Object.keys(templates), ['ns"\\greeting']);
});

test('ts wrapper imports hogan through its default export', t => {
  const directory = setup(t);
  const output = hulk(directory, '--wrapper', 'ts');
  assert.match(output, /^import Hogan from "@profoundlogic\/hogan";\n/);
  assert.match(output, /templates\["greeting"\] = new Hogan\.Template/);
});

test('ts wrapper adds a render function for each template without partials', t => {
  const directory = setup(t);
  writeFileSync(join(directory, 'with-partial.mustache'), '{{>icon}} {{name}}\n');
  const output = hulk(directory, '--wrapper', 'ts');
  assert.match(output, /^import \* as f from "\.\/template-functions";$/m);
  assert.match(output, /^renderFunctions\["greeting"\] = f\.renderFunction\(/m);
  assert.match(output, /f\.escape\(f\.find\(c, "name"\)\)/);
  assert.doesNotMatch(output, /renderFunctions\["with-partial"\]/);
  assert.match(output, /templates\["with-partial"\] = new Hogan\.Template/);
});
