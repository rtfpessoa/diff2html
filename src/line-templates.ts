/**
 * Plain functions that render the default templates drawn once per diff line, with the exact output Hogan gives for
 * them. Rendering a line through Hogan takes about three times as long, and these templates run for every line.
 *
 * They only stand in for the default templates (see HoganJsUtils.render), and only for the values the renderers pass:
 * strings, numbers, booleans, null and undefined. Any other value returns undefined, and Hogan renders the template.
 * The tests compare both for every combination of values, so a change to a template that is not made here fails them.
 */

type Params = Record<string, unknown>;
type Scalar = string | number | boolean | null | undefined;

function isScalar(value: unknown): value is Scalar {
  return value === null || (typeof value !== 'object' && typeof value !== 'function');
}

/** Hogan's `{{{key}}}`: a missing, null or undefined value renders as nothing */
function raw(value: Scalar): string {
  return value === null || value === undefined ? '' : String(value);
}

const hoganEntities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' };
const hoganSpecialCharacter = /[&<>"']/;
const hoganSpecialCharacters = /[&<>"']/g;

/** Hogan's `{{key}}`: the raw value with Hogan's HTML escaping */
function escaped(value: Scalar): string {
  const text = raw(value);
  return hoganSpecialCharacter.test(text)
    ? text.replace(hoganSpecialCharacters, character => hoganEntities[character])
    : text;
}

function scalars(params: Params, keys: readonly string[]): Scalar[] | undefined {
  const values = keys.map(key => params[key]);
  return values.every(isScalar) ? (values as Scalar[]) : undefined;
}

const lineKeys = ['type', 'lineClass', 'contentClass', 'prefix', 'content', 'lineNumber'] as const;

/** `generic-line.mustache` */
function genericLine(params: Params): string | undefined {
  const values = scalars(params, lineKeys);
  if (values === undefined) return undefined;
  const [type, lineClass, contentClass, prefix, content, lineNumber] = values;
  return (
    `<tr>\n    <td class="${escaped(lineClass)} ${escaped(type)}">\n      ${raw(lineNumber)}\n    </td>\n` +
    `    <td class="${escaped(type)}">\n        <div class="${escaped(contentClass)}">\n` +
    `            <span class="d2h-code-line-prefix">${prefix ? raw(prefix) : '&nbsp;'}</span>\n` +
    `            <span class="d2h-code-line-ctn">${content ? raw(content) : '<br>'}</span>\n` +
    `        </div>\n    </td>\n</tr>`
  );
}

const numberKeys = ['oldNumber', 'newNumber'] as const;

/** `line-by-line-numbers.mustache` */
function lineByLineNumbers(params: Params): string | undefined {
  const values = scalars(params, numberKeys);
  if (values === undefined) return undefined;
  const [oldNumber, newNumber] = values;
  return `<div class="line-num1">${escaped(oldNumber)}</div>\n<div class="line-num2">${escaped(newNumber)}</div>`;
}

/** Fast renderers by template key, for the default template of that key only */
export const lineTemplates: Readonly<Record<string, (params: Params) => string | undefined>> = {
  'generic-line': genericLine,
  'line-by-line-numbers': lineByLineNumbers,
};
