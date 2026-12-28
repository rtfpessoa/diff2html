/*
 * Adapted Highlight.js Internal APIs
 * Used to highlight selected html elements using context
 */

import type { HLJSApi } from 'highlight.js';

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

// Only the extensions that highlight.js does not know or gives to another language: `getLanguage` looks up the rest there.
// Partly from https://github.com/exercism/v2-website/blob/main/config/initializers/prism.rb#L187-L315
const languagesToExt: { [_: string]: string } = {
  adb: 'ada',
  ads: 'ada',
  scpt: 'applescript',
  asc: 'asciidoc',
  ahkl: 'autohotkey',
  au3: 'autoit',
  b: 'basic',
  cats: 'c',
  idc: 'c',
  boot: 'clojure',
  cl2: 'clojure',
  cljc: 'clojure',
  cljs: 'clojure',
  'cljs.hl': 'clojure',
  cljscm: 'clojure',
  cljx: 'clojure',
  hic: 'clojure',
  _coffee: 'coffeescript',
  cake: 'coffeescript',
  cjsx: 'coffeescript',
  csx: 'csharp',
  di: 'd',
  mdown: 'markdown',
  mdwn: 'markdown',
  mkdn: 'markdown',
  ronn: 'markdown',
  workbook: 'markdown',
  builder: 'ruby',
  eye: 'ruby',
  god: 'ruby',
  jbuilder: 'ruby',
  mspec: 'ruby',
  pluginspec: 'ruby',
  rabl: 'ruby',
  rake: 'ruby',
  rbuild: 'ruby',
  rbw: 'ruby',
  rbx: 'ruby',
  ru: 'ruby',
  spec: 'ruby',
  watchr: 'ruby',
  'app.src': 'erlang',
  escript: 'erlang',
  hrl: 'erlang',
  xrl: 'erlang',
  yrl: 'erlang',
  f: 'fortran',
  f03: 'fortran',
  f08: 'fortran',
  f77: 'fortran',
  for: 'fortran',
  fpp: 'fortran',
  fsx: 'fsharp',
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
  bal: 'go',
  gololang: 'golo',
  grt: 'groovy',
  gtpl: 'groovy',
  gvy: 'groovy',
  'haml.deface': 'haml',
  hsc: 'haskell',
  idr: 'haskell',
  purs: 'haskell',
  hxsl: 'haxe',
  cfg: 'ini',
  prefs: 'ini',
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
  njs: 'javascript',
  pac: 'javascript',
  sjs: 'javascript',
  ssjs: 'javascript',
  xsjs: 'javascript',
  xsjslib: 'javascript',
  cfc: 'javascript',
  avsc: 'json',
  geojson: 'json',
  gltf: 'json',
  'json-tmlanguage': 'json',
  jsonl: 'json',
  tfstate: 'json',
  'tfstate.backup': 'json',
  topojson: 'json',
  webapp: 'json',
  webmanifest: 'json',
  jl: 'julia',
  factor: 'lisp',
  _ls: 'livescript',
  nse: 'lua',
  p8: 'lua',
  pd_lua: 'lua',
  rbxs: 'lua',
  wlua: 'lua',
  mkfile: 'makefile',
  miz: 'mizar',
  voc: 'mizar',
  al: 'perl',
  cgi: 'perl',
  fcgi: 'perl',
  ph: 'perl',
  plx: 'perl',
  psgi: 'perl',
  t: 'perl',
  monkey2: 'monkey',
  nimrod: 'nim',
  nsi: 'nsis',
  nsh: 'nsis',
  m: 'objectivec',
  fun: 'ocaml',
  sig: 'ocaml',
  ml: 'ocaml',
  mli: 'ocaml',
  eliom: 'ocaml',
  eliomi: 'ocaml',
  ml4: 'ocaml',
  mll: 'ocaml',
  mly: 'ocaml',
  aw: 'php',
  ctp: 'php',
  inc: 'php',
  php3: 'php',
  php4: 'php',
  php5: 'php',
  phps: 'php',
  phpt: 'php',
  psd1: 'powershell',
  psm1: 'powershell',
  pro: 'prolog',
  yap: 'prolog',
  bzl: 'python',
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
  rsx: 'r',
  'rs.in': 'rust',
  kojo: 'scala',
  sbt: 'scala',
  sc: 'scala',
  sch: 'scheme',
  sld: 'scheme',
  sls: 'scheme',
  sps: 'scheme',
  ss: 'scheme',
  rkt: 'scheme',
  cql: 'sql',
  ddl: 'sql',
  mysql: 'sql',
  prc: 'sql',
  tab: 'sql',
  udf: 'sql',
  viw: 'sql',
  mir: 'yaml',
  reek: 'yaml',
  rviz: 'yaml',
  'sublime-syntax': 'yaml',
  syntax: 'yaml',
  'yaml-tmlanguage': 'yaml',
  'yml.mysql': 'yaml',
  adp: 'tcl',
  tm: 'tcl',
  veo: 'verilog',
  vhd: 'vhdl',
  vhf: 'vhdl',
  vhi: 'vhdl',
  vho: 'vhdl',
  vhs: 'vhdl',
  vht: 'vhdl',
  vhw: 'vhdl',
  // highlight.js gives these to PureBasic and Nested Text, but they are also protobuf and N-Triples files.
  nt: 'plaintext',
  pb: 'plaintext',
  // highlight.js gives this to shell sessions, but `bin/console` is a script in Ruby or PHP.
  console: 'plaintext',
  // highlight.js gives this to Python profiler results, but `.profile` is a shell file.
  profile: 'bash',
  // Older versions of highlight.js do not know these.
  ex: 'elixir',
  exs: 'elixir',
  ktm: 'kotlin',
  pde: 'processing',
  proto: 'protobuf',
  scm: 'scheme',
  zsh: 'bash',
};

/**
 * The highlight.js name of the language of files with @fileExtension, which is the whole name of a file that has no
 * extension, or `plaintext` when @hljs does not know it.
 */
export function getLanguage(fileExtension: string, hljs: Pick<HLJSApi, 'getLanguage' | 'listLanguages'>): string {
  // Extensions such as `.R` and `.F90` are often in upper case.
  const extension = fileExtension.toLowerCase();
  // Only the map's own keys: an extension such as `.constructor` names an Object.prototype member.
  if (Object.prototype.hasOwnProperty.call(languagesToExt, extension)) {
    return languagesToExt[extension];
  }
  const language = hljs.getLanguage(extension);
  // An extension such as `cc` is an alias, which gives the same object as the name of its language, `cpp`.
  const name = language && hljs.listLanguages().find(name => hljs.getLanguage(name) === language);
  return name ?? 'plaintext';
}
