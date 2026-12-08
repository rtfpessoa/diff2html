// eslint-disable-next-line @typescript-eslint/triple-slash-reference
/// <reference path="../typings/profoundlogic__hogan.d.ts" />

import hogan from '@profoundlogic/hogan';

/**
 * Writes the source of a plain render function for a template, built from the tree Hogan parses it into, so the
 * whitespace rules match Hogan. The function calls the helpers in src/template-functions.ts, imported as `f`.
 *
 * Partials, template inheritance and the implicit iterator `{{.}}` are not supported: those templates get no
 * function and render with Hogan.
 */

interface TemplateNode {
  tag: string;
  n?: string;
  text?: unknown;
  nodes?: TemplateNode[];
}

class UnsupportedTemplate extends Error {}

interface Output {
  usesScopes: boolean;
}

function lookup(name: string, output: Output): string {
  output.usesScopes = true;
  if (!name.includes('.')) return `f.find(c, ${JSON.stringify(name)})`;
  if (name === '.') throw new UnsupportedTemplate();
  return `f.findDotted(c, ${JSON.stringify(name.split('.'))})`;
}

function section(node: TemplateNode, depth: number, output: Output): string[] {
  const items = `items${depth}`;
  const index = `i${depth}`;
  return [
    `if (f.openSection(${lookup(node.n ?? '', output)}, c)) {`,
    `const ${items} = f.sectionItems(c);`,
    `for (let ${index} = 0; ${index} < (${items} ? ${items}.length : 1); ${index}++) {`,
    `if (${items}) c.push(${items}[${index}]);`,
    ...statements(node.nodes ?? [], depth + 1, output),
    `if (${items}) c.pop();`,
    '}',
    'c.pop();',
    '}',
  ];
}

function invertedSection(node: TemplateNode, depth: number, output: Output): string[] {
  return [`if (!f.isTruthy(${lookup(node.n ?? '', output)})) {`, ...statements(node.nodes ?? [], depth, output), '}'];
}

function statements(nodes: readonly TemplateNode[], depth: number, output: Output): string[] {
  const lines: string[] = [];
  let literal = '';
  const appendLiteral = (): void => {
    if (literal) lines.push(`o += ${JSON.stringify(literal)};`);
    literal = '';
  };

  nodes.forEach(node => {
    switch (node.tag) {
      case '_t':
        literal += String(node.text);
        return;
      case '\n':
        literal += '\n';
        return;
      case '>':
      case '<':
      case '$':
        throw new UnsupportedTemplate();
    }
    appendLiteral();
    switch (node.tag) {
      case '_v':
        lines.push(`o += f.escape(${lookup(node.n ?? '', output)});`);
        return;
      case '{':
      case '&':
        lines.push(`o += f.text(${lookup(node.n ?? '', output)});`);
        return;
      case '#':
        lines.push(...section(node, depth, output));
        return;
      case '^':
        lines.push(...invertedSection(node, depth, output));
        return;
    }
    // Like Hogan.walk, tags without code of their own, such as comments, render nothing.
  });
  appendLiteral();
  return lines;
}

/** Returns the source of the render function for a template, or undefined when Hogan must render it */
export function renderFunctionSource(template: string): string | undefined {
  const output: Output = { usesScopes: false };
  let body: string[];
  try {
    body = statements(hogan.parse(hogan.scan(template)) as TemplateNode[], 0, output);
  } catch (error) {
    if (error instanceof UnsupportedTemplate) return undefined;
    throw error;
  }
  const parameters = output.usesScopes ? 'c: f.Scopes' : '';
  return `f.renderFunction((${parameters}): string => {\nlet o = "";\n${body.join('\n')}\nreturn o;\n})`;
}
