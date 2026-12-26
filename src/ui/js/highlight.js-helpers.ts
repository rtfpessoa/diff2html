/*
 * Adapted Highlight.js Internal APIs
 * Used to highlight selected html elements using context
 */

const spanStart = '<span class="';

// Check the raw token grammar before the HTML parser can repair or discard invalid markup.
export function isHighlightMarkup(value: string): boolean {
  let depth = 0;
  for (let tag = value.indexOf('<'); tag !== -1;) {
    const next = value.indexOf('<', tag + 1);
    if (value.startsWith('</span>', tag)) {
      if (--depth < 0) return false;
    } else {
      if (!value.startsWith(spanStart, tag)) return false;
      const quote = value.indexOf('"', tag + spanStart.length);
      if (quote === -1 || value[quote + 1] !== '>' || (next !== -1 && next < quote)) return false;
      depth++;
    }
    tag = next;
  }
  return depth === 0;
}

type NodeEvent<T = Node> = { event: 'start' | 'stop'; offset: number; node: T };

export function nodeStream(root: Node, emitted?: WeakSet<Node>): NodeEvent[] {
  const events: NodeEvent[] = [];
  let offset = 0;
  function visit(node: Node): void {
    for (let child = node.firstChild; child !== null; child = child.nextSibling) {
      if (child.nodeType === 3) {
        offset += child.nodeValue!.length;
      } else {
        const authored = !emitted?.has(child);
        if (authored) events.push({ event: 'start', offset, node: child });
        visit(child);
        if (authored) events.push({ event: 'stop', offset, node: child });
      }
    }
  }
  visit(root);
  return events;
}

export function splitHighlightedLines<T>(
  lines: string[],
  text: string,
  events: NodeEvent<T>[],
): NodeEvent<T>[][] | null {
  if (lines.join('\n') !== text) return null;
  const result: NodeEvent<T>[][] = [];
  const stack: T[] = [];
  let cursor = 0;
  let start = 0;
  for (const line of lines) {
    const end = start + line.length;
    const segment = stack.map<NodeEvent<T>>(node => ({ event: 'start', offset: 0, node }));
    let previous = start;
    while (cursor < events.length && events[cursor].offset <= end) {
      const { event, node, offset } = events[cursor++];
      if (!Number.isSafeInteger(offset) || offset < previous) return null;
      if (event === 'start') stack.push(node);
      else if (!stack.length || stack.pop() !== node) return null;
      segment.push({ event, node, offset: offset - start });
      previous = offset;
    }
    for (let i = stack.length - 1; i >= 0; i--) {
      segment.push({ event: 'stop', offset: line.length, node: stack[i] });
    }
    result.push(segment);
    start = end + 1;
  }
  return stack.length === 0 && cursor === events.length ? result : null;
}

// Bound the lexer input and temporary token DOM, including when a few source lines are very long.
const maxHunkSideLines = 256;
const maxHunkSideLength = 32 * 1024;

export function selectHunkLines<T, U>(
  sides: readonly [T[], T[]],
  getText: (target: T) => string,
  highlightSide: (lines: string[]) => U[] | null,
): Map<T, U> | 'over-budget' | null {
  if (sides.some(side => side.length > maxHunkSideLines)) return 'over-budget';
  const snippets = sides.map(side => side.map(getText));
  for (const lines of snippets) {
    let length = lines.length - 1;
    for (const line of lines) {
      length += line.length;
      if (length > maxHunkSideLength) return 'over-budget';
      if (line.includes('\n')) return null;
    }
  }

  const selected = new Map<T, U>();
  // The new side overwrites the old side only for targets shared by unified context rows.
  for (const [index, side] of sides.entries()) {
    if (!side.length) continue;
    const tokens = highlightSide(snippets[index]);
    if (tokens?.length !== side.length) return null;
    side.forEach((target, index) => selected.set(target, tokens[index]));
  }
  return selected;
}

export function mergeStreams(
  target: Element,
  highlighted: NodeEvent[],
  value: string,
  emitted: WeakSet<Node>,
): DocumentFragment {
  const original =
    target.childNodes.length === 1 && target.firstChild!.nodeType === 3 ? [] : nodeStream(target, emitted);
  const fragment = target.ownerDocument.createDocumentFragment();
  const syntax: Node[] = [];
  let parent: Node = fragment;
  let offset = 0;
  let sourceIndex = 0;
  let syntaxIndex = 0;

  function appendText(end: number): void {
    if (offset < end) parent.appendChild(target.ownerDocument.createTextNode(value.slice(offset, end)));
    offset = end;
  }

  function open(node: Node, token: boolean): void {
    // Template contents, unlike normal authored children, aren't in the text/event stream.
    const clone = node.cloneNode(node.nodeName === 'TEMPLATE');
    parent.appendChild(clone);
    parent = clone;
    if (token) emitted.add(clone);
  }

  function render({ event, node }: NodeEvent, token: boolean): void {
    if (event === 'start') open(node, token);
    else parent = parent.parentNode!;
  }

  function originalFirst(): boolean {
    const source = original[sourceIndex];
    const token = highlighted[syntaxIndex];
    return (
      source !== undefined &&
      (token === undefined ||
        source.offset < token.offset ||
        (source.offset === token.offset && token.event === 'start'))
    );
  }

  while (sourceIndex < original.length || syntaxIndex < highlighted.length) {
    if (originalFirst()) {
      appendText(original[sourceIndex].offset);
      // Original markup stays outside syntax at its boundaries, including when a token crosses it.
      for (let i = 0; i < syntax.length; i++) parent = parent.parentNode!;
      do {
        render(original[sourceIndex++], false);
      } while (originalFirst() && original[sourceIndex].offset === offset);
      syntax.forEach(node => open(node, true));
    } else {
      const token = highlighted[syntaxIndex++];
      appendText(token.offset);
      const stop = highlighted[syntaxIndex];
      if (
        original.length === 0 &&
        token.event === 'start' &&
        stop?.node === token.node &&
        token.node.firstChild?.nodeType === 3 &&
        token.node.firstChild === token.node.lastChild &&
        token.node.firstChild.nodeValue === value.slice(offset, stop.offset)
      ) {
        // A whole, unnested token on a plain source line can be moved from the inert parse.
        parent.appendChild(token.node);
        emitted.add(token.node);
        offset = stop.offset;
        syntaxIndex++;
      } else {
        if (token.event === 'start') syntax.push(token.node);
        else syntax.pop();
        render(token, true);
      }
    }
  }
  appendText(value.length);
  return fragment;
}

// Sourced from https://github.com/highlightjs/highlight.js/blob/main/SUPPORTED_LANGUAGES.md and
// https://github.com/exercism/v2-website/blob/main/config/initializers/prism.rb#L187-L315
const languagesToExt: { [_: string]: string } = {
  '1c': '1c',
  abnf: 'abnf',
  accesslog: 'accesslog',
  as: 'actionscript',
  adb: 'ada',
  ada: 'ada',
  ads: 'ada',
  angelscript: 'angelscript',
  // asc: 'angelscript',
  apache: 'apache',
  applescript: 'applescript',
  scpt: 'applescript',
  arcade: 'arcade',
  cpp: 'cpp',
  hpp: 'cpp',
  cc: 'cpp',
  hh: 'cpp',
  'c++': 'cpp',
  'h++': 'cpp',
  cxx: 'cpp',
  hxx: 'cpp',
  arduino: 'arduino',
  ino: 'arduino',
  armasm: 'armasm',
  arm: 'armasm',
  xml: 'xml',
  html: 'xml',
  xhtml: 'xml',
  rss: 'xml',
  atom: 'xml',
  xjb: 'xml',
  xsd: 'xml',
  xsl: 'xml',
  plist: 'xml',
  svg: 'xml',
  wsf: 'xml',
  asciidoc: 'asciidoc',
  adoc: 'asciidoc',
  asc: 'asciidoc',
  aspectj: 'aspectj',
  ahk: 'autohotkey',
  ahkl: 'autohotkey',
  au3: 'autoit',
  avrasm: 'avrasm',
  awk: 'awk',
  axapta: 'axapta',
  'x++': 'axapta',
  bash: 'bash',
  sh: 'bash',
  zsh: 'bash',
  b: 'basic',
  bnf: 'bnf',
  bf: 'brainfuck',
  c: 'c',
  h: 'c',
  cats: 'c',
  idc: 'c',
  cal: 'cal',
  capnproto: 'capnproto',
  capnp: 'capnproto',
  ceylon: 'ceylon',
  clean: 'clean',
  icl: 'clean',
  dcl: 'clean',
  clj: 'clojure',
  boot: 'clojure',
  cl2: 'clojure',
  cljc: 'clojure',
  cljs: 'clojure',
  'cljs.hl': 'clojure',
  cljscm: 'clojure',
  cljx: 'clojure',
  edn: 'clojure',
  hic: 'clojure',
  'clojure-repl': 'clojure-repl',
  cmake: 'cmake',
  'cmake.in': 'cmake',
  coffee: 'coffeescript',
  _coffee: 'coffeescript',
  cake: 'coffeescript',
  cjsx: 'coffeescript',
  iced: 'coffeescript',
  cson: 'coffeescript',
  coq: 'coq',
  cos: 'cos',
  cls: 'cos',
  crmsh: 'crmsh',
  crm: 'crmsh',
  pcmk: 'crmsh',
  cr: 'crystal',
  cs: 'csharp',
  csx: 'csharp',
  csp: 'csp',
  css: 'css',
  d: 'd',
  di: 'd',
  md: 'markdown',
  markdown: 'markdown',
  mdown: 'markdown',
  mdwn: 'markdown',
  mkd: 'markdown',
  mkdn: 'markdown',
  mkdown: 'markdown',
  ronn: 'markdown',
  workbook: 'markdown',
  dart: 'dart',
  dpr: 'delphi',
  dfm: 'delphi',
  pas: 'delphi',
  pascal: 'delphi',
  diff: 'diff',
  patch: 'diff',
  django: 'django',
  jinja: 'django',
  dns: 'dns',
  zone: 'dns',
  bind: 'dns',
  dockerfile: 'dockerfile',
  docker: 'dockerfile',
  dos: 'dos',
  bat: 'dos',
  cmd: 'dos',
  dsconfig: 'dsconfig',
  dts: 'dts',
  dust: 'dust',
  dst: 'dust',
  ebnf: 'ebnf',
  ex: 'elixir',
  exs: 'elixir',
  elm: 'elm',
  rb: 'ruby',
  builder: 'ruby',
  eye: 'ruby',
  gemspec: 'ruby',
  god: 'ruby',
  jbuilder: 'ruby',
  mspec: 'ruby',
  pluginspec: 'ruby',
  podspec: 'ruby',
  rabl: 'ruby',
  rake: 'ruby',
  rbuild: 'ruby',
  rbw: 'ruby',
  rbx: 'ruby',
  ru: 'ruby',
  ruby: 'ruby',
  spec: 'ruby',
  thor: 'ruby',
  watchr: 'ruby',
  erb: 'erb',
  'erlang-repl': 'erlang-repl',
  erl: 'erlang',
  'app.src': 'erlang',
  escript: 'erlang',
  hrl: 'erlang',
  xrl: 'erlang',
  yrl: 'erlang',
  excel: 'excel',
  xls: 'excel',
  xlsx: 'excel',
  fix: 'fix',
  flix: 'flix',
  f90: 'fortran',
  f: 'fortran',
  f03: 'fortran',
  f08: 'fortran',
  f77: 'fortran',
  f95: 'fortran',
  for: 'fortran',
  fpp: 'fortran',
  fs: 'fsharp',
  fsx: 'fsharp',
  gams: 'gams',
  gms: 'gams',
  gauss: 'gauss',
  gss: 'gauss',
  gcode: 'gcode',
  nc: 'gcode',
  gherkin: 'gherkin',
  feature: 'gherkin',
  glsl: 'glsl',
  fp: 'glsl',
  frag: 'glsl',
  frg: 'glsl',
  fsh: 'glsl',
  fshader: 'glsl',
  geo: 'glsl',
  geom: 'glsl',
  glslv: 'glsl',
  gshader: 'glsl',
  shader: 'glsl',
  tesc: 'glsl',
  tese: 'glsl',
  vert: 'glsl',
  vrx: 'glsl',
  vsh: 'glsl',
  vshader: 'glsl',
  gml: 'gml',
  go: 'go',
  bal: 'go',
  golo: 'golo',
  gololang: 'golo',
  gradle: 'gradle',
  graphql: 'graphql',
  gql: 'graphql',
  groovy: 'groovy',
  grt: 'groovy',
  gtpl: 'groovy',
  gvy: 'groovy',
  haml: 'haml',
  'haml.deface': 'haml',
  handlebars: 'handlebars',
  hbs: 'handlebars',
  'html.hbs': 'handlebars',
  'html.handlebars': 'handlebars',
  hs: 'haskell',
  hsc: 'haskell',
  idr: 'haskell',
  purs: 'haskell',
  hx: 'haxe',
  hxsl: 'haxe',
  hsp: 'hsp',
  htmlbars: 'htmlbars',
  http: 'http',
  https: 'http',
  hy: 'hy',
  inform7: 'inform7',
  i7: 'inform7',
  ini: 'ini',
  toml: 'ini',
  cfg: 'ini',
  prefs: 'ini',
  // properties: 'ini',
  irpf90: 'irpf90',
  isbl: 'isbl',
  java: 'java',
  jsp: 'java',
  js: 'javascript',
  jsx: 'javascript',
  _js: 'javascript',
  bones: 'javascript',
  es: 'javascript',
  es6: 'javascript',
  gs: 'javascript',
  jake: 'javascript',
  jsb: 'javascript',
  jscad: 'javascript',
  jsfl: 'javascript',
  jsm: 'javascript',
  jss: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  njs: 'javascript',
  pac: 'javascript',
  sjs: 'javascript',
  ssjs: 'javascript',
  xsjs: 'javascript',
  xsjslib: 'javascript',
  cfc: 'javascript',
  'jboss-cli': 'jboss-cli',
  json: 'json',
  jsonc: 'json',
  json5: 'json',
  avsc: 'json',
  geojson: 'json',
  gltf: 'json',
  'JSON-tmLanguage': 'json',
  jsonl: 'json',
  tfstate: 'json',
  'tfstate.backup': 'json',
  topojson: 'json',
  webapp: 'json',
  webmanifest: 'json',
  jl: 'julia',
  'julia-repl': 'julia-repl',
  kt: 'kotlin',
  ktm: 'kotlin',
  kts: 'kotlin',
  lasso: 'lasso',
  // ls: 'lasso',
  lassoscript: 'lasso',
  tex: 'latex',
  ldif: 'ldif',
  leaf: 'leaf',
  less: 'less',
  lisp: 'lisp',
  factor: 'lisp',
  livecodeserver: 'livecodeserver',
  ls: 'livescript',
  _ls: 'livescript',
  llvm: 'llvm',
  lsl: 'lsl',
  lua: 'lua',
  nse: 'lua',
  p8: 'lua',
  pd_lua: 'lua',
  rbxs: 'lua',
  wlua: 'lua',
  mak: 'makefile',
  make: 'makefile',
  mk: 'makefile',
  mkfile: 'makefile',
  mathematica: 'mathematica',
  mma: 'mathematica',
  wl: 'mathematica',
  matlab: 'matlab',
  maxima: 'maxima',
  mel: 'mel',
  mercury: 'mercury',
  mipsasm: 'mipsasm',
  miz: 'mizar',
  voc: 'mizar',
  al: 'perl',
  cgi: 'perl',
  fcgi: 'perl',
  perl: 'perl',
  ph: 'perl',
  plx: 'perl',
  pl: 'perl',
  pm: 'perl',
  psgi: 'perl',
  t: 'perl',
  mojolicious: 'mojolicious',
  monkey: 'monkey',
  monkey2: 'monkey',
  moonscript: 'moonscript',
  moon: 'moonscript',
  n1ql: 'n1ql',
  nginxconf: 'nginx',
  nim: 'nim',
  nimrod: 'nim',
  nix: 'nix',
  nsi: 'nsis',
  nsh: 'nsis',
  m: 'objectivec',
  objc: 'objectivec',
  mm: 'objectivec',
  'obj-c': 'objectivec',
  'obj-c++': 'objectivec',
  'objective-c++': 'objectivec',
  fun: 'ocaml',
  sig: 'ocaml',
  // sml: 'ocaml',
  ml: 'ocaml',
  mli: 'ocaml',
  eliom: 'ocaml',
  eliomi: 'ocaml',
  ml4: 'ocaml',
  mll: 'ocaml',
  mly: 'ocaml',
  openscad: 'openscad',
  scad: 'openscad',
  oxygene: 'oxygene',
  parser3: 'parser3',
  pf: 'pf',
  'pf.conf': 'pf',
  pgsql: 'pgsql',
  postgres: 'pgsql',
  postgresql: 'pgsql',
  php: 'php',
  aw: 'php',
  ctp: 'php',
  inc: 'php',
  php3: 'php',
  php4: 'php',
  php5: 'php',
  phps: 'php',
  phpt: 'php',
  'php-template': 'php-template',
  plaintext: 'plaintext',
  txt: 'plaintext',
  text: 'plaintext',
  pony: 'pony',
  ps: 'powershell',
  ps1: 'powershell',
  psd1: 'powershell',
  psm1: 'powershell',
  pde: 'processing',
  profile: 'profile',
  pro: 'prolog',
  prolog: 'prolog',
  yap: 'prolog',
  properties: 'properties',
  proto: 'protobuf',
  puppet: 'puppet',
  pp: 'puppet',
  purebasic: 'purebasic',
  py: 'python',
  bzl: 'python',
  gyp: 'python',
  gypi: 'python',
  lmi: 'python',
  py3: 'python',
  pyde: 'python',
  pyi: 'python',
  pyp: 'python',
  pyt: 'python',
  pyw: 'python',
  rpy: 'python',
  tac: 'python',
  wsgi: 'python',
  xpy: 'python',
  'python-repl': 'python-repl',
  pycon: 'python-repl',
  q: 'q',
  k: 'q',
  kdb: 'q',
  qml: 'qml',
  r: 'r',
  rd: 'r',
  rsx: 'r',
  reasonml: 'reasonml',
  re: 'reasonml',
  rib: 'rib',
  roboconf: 'roboconf',
  graph: 'roboconf',
  instances: 'roboconf',
  routeros: 'routeros',
  rsl: 'rsl',
  ruleslanguage: 'ruleslanguage',
  rs: 'rust',
  'rs.in': 'rust',
  sas: 'sas',
  // pony: 'scala',
  scala: 'scala',
  kojo: 'scala',
  sbt: 'scala',
  sc: 'scala',
  scm: 'scheme',
  sch: 'scheme',
  sld: 'scheme',
  sls: 'scheme',
  sps: 'scheme',
  ss: 'scheme',
  rkt: 'scheme',
  scilab: 'scilab',
  sci: 'scilab',
  scss: 'scss',
  shell: 'shell',
  smali: 'smali',
  st: 'smalltalk',
  sml: 'sml',
  sqf: 'sqf',
  sql: 'sql',
  cql: 'sql',
  ddl: 'sql',
  mysql: 'sql',
  prc: 'sql',
  tab: 'sql',
  udf: 'sql',
  viw: 'sql',
  stan: 'stan',
  stanfuncs: 'stan',
  stata: 'stata',
  do: 'stata',
  ado: 'stata',
  step21: 'step21',
  step: 'step21',
  stp: 'step21',
  p21: 'step21',
  styl: 'stylus',
  subunit: 'subunit',
  swift: 'swift',
  taggerscript: 'taggerscript',
  yml: 'yaml',
  mir: 'yaml',
  reek: 'yaml',
  rviz: 'yaml',
  'sublime-syntax': 'yaml',
  syntax: 'yaml',
  yaml: 'yaml',
  'yaml-tmlanguage': 'yaml',
  'yml.mysql': 'yaml',
  tap: 'tap',
  tcl: 'tcl',
  adp: 'tcl',
  tm: 'tcl',
  tk: 'tcl',
  thrift: 'thrift',
  tp: 'tp',
  twig: 'twig',
  craftcms: 'twig',
  ts: 'typescript',
  tsx: 'typescript',
  mts: 'typescript',
  cts: 'typescript',
  vala: 'vala',
  vbnet: 'vbnet',
  vb: 'vbnet',
  vbscript: 'vbscript',
  vbs: 'vbscript',
  'vbscript-html': 'vbscript-html',
  v: 'verilog',
  veo: 'verilog',
  sv: 'verilog',
  svh: 'verilog',
  vhdl: 'vhdl',
  vhd: 'vhdl',
  vhf: 'vhdl',
  vhi: 'vhdl',
  vho: 'vhdl',
  vhs: 'vhdl',
  vht: 'vhdl',
  vhw: 'vhdl',
  vim: 'vim',
  x86asm: 'x86asm',
  xl: 'xl',
  xquery: 'xquery',
  xpath: 'xquery',
  xq: 'xquery',
  xqm: 'xquery',
  zephir: 'zephir',
  zep: 'zephir',
};

export function getLanguage(fileExtension: string): string {
  // Extensions such as `.R` and `.F90` are often in upper case.
  const extension = [fileExtension, fileExtension.toLowerCase()].find(isKnownExtension);
  return extension === undefined ? 'plaintext' : languagesToExt[extension];
}

function isKnownExtension(fileExtension: string): boolean {
  // Only the map's own keys: an extension such as `.constructor` names an Object.prototype member.
  return Object.prototype.hasOwnProperty.call(languagesToExt, fileExtension);
}
