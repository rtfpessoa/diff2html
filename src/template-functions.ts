/**
 * Runtime for the render functions that scripts/hulk.ts generates from the default templates. Rendering a line
 * through Hogan takes about three times as long as a plain function, and the line templates run once per diff line.
 *
 * Each helper does what the Hogan.Template method named in its comment does, so a generated function gives the output
 * Hogan gives. Hogan lambdas are the exception: a generated function returns undefined when it finds a function
 * value, and the caller renders the template with Hogan instead.
 */

export type Scopes = unknown[];
export type RenderFunction = (params: object) => string | undefined;

const lambdaFound = new Error('A template value is a function, which Hogan renders as a lambda');

function notLambda(value: unknown): unknown {
  if (typeof value === 'function') throw lambdaFound;
  return value;
}

/** findInScope in Hogan, without the modelGet option */
function findInScope(key: string, scope: unknown): unknown {
  return scope !== null && typeof scope === 'object' ? (scope as Record<string, unknown>)[key] : undefined;
}

/**
 * Hogan.Template.f: the value of a name without a dot, from the innermost scope that has it. Hogan gives false
 * instead of '' for a missing section name, which renders the same.
 */
export function find(scopes: Scopes, key: string): unknown {
  for (let i = scopes.length - 1; i >= 0; i--) {
    const value = findInScope(key, scopes[i]);
    if (value !== undefined) return notLambda(value);
  }
  return '';
}

/** Hogan.Template.d: the value of a dotted name, other than the implicit iterator '.' */
export function findDotted(scopes: Scopes, names: readonly string[]): unknown {
  let value = find(scopes, names[0]);
  for (let i = 1; i < names.length; i++) {
    const next = findInScope(names[i], value);
    value = next === undefined ? '' : notLambda(next);
  }
  return value;
}

/** Hogan.Template.s for an inverted section: whether a section over this value renders */
export function isTruthy(value: unknown): boolean {
  return !(Array.isArray(value) && value.length === 0) && !!value;
}

/** Hogan.Template.s for a section: whether it renders, after pushing the scope it renders in */
export function openSection(value: unknown, scopes: Scopes): boolean {
  if (!isTruthy(value)) return false;
  scopes.push(typeof value === 'object' ? value : scopes[scopes.length - 1]);
  return true;
}

/** Hogan.Template.rs: the items an open section renders once each, or undefined to render it once */
export function sectionItems(scopes: Scopes): readonly unknown[] | undefined {
  const tail = scopes[scopes.length - 1];
  return Array.isArray(tail) ? tail : undefined;
}

/** coerceToString in Hogan, for `{{{name}}}` */
export function text(value: unknown): string {
  return String(value === null || value === undefined ? '' : value);
}

const hoganEntities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' };
const hoganSpecialCharacter = /[&<>"']/;
const hoganSpecialCharacters = /[&<>"']/g;

/** hoganEscape, for `{{name}}` */
export function escape(value: unknown): string {
  const str = text(value);
  return hoganSpecialCharacter.test(str) ? str.replace(hoganSpecialCharacters, char => hoganEntities[char]) : str;
}

/** Wraps a generated body, which renders from a scope stack, into a function of the template params */
export function renderFunction(render: (scopes: Scopes) => string): RenderFunction {
  return params => {
    try {
      return render([params]);
    } catch (error) {
      if (error === lambdaFound) return undefined;
      throw error;
    }
  };
}
