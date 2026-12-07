import { defaultTemplates } from '../diff2html-templates';
import HoganJsUtils from '../hoganjs-utils';
import { lineTemplates } from '../line-templates';

type Params = Record<string, unknown>;

/** Every combination of the values given for each key */
function combinations(valuesByKey: Record<string, unknown[]>): Params[] {
  return Object.entries(valuesByKey).reduce<Params[]>(
    (all, [key, values]) => all.flatMap(params => values.map(value => ({ ...params, [key]: value }))),
    [{}],
  );
}

const special = `a&b<c>"d'e/f`;
const truthyAndFalsy = [undefined, null, '', ' ', '+', '&nbsp;', special, 0, 7, true, false];

const lineParams = combinations({
  type: ['d2h-ins', special, '', undefined],
  lineClass: ['d2h-code-linenumber', special],
  contentClass: ['d2h-code-line', special],
  prefix: truthyAndFalsy,
  content: [...truthyAndFalsy, '<ins>a</ins>'],
  lineNumber: [undefined, null, '', '<div class="line-num1">1</div>', 0, 12],
});

const numberParams = combinations({
  oldNumber: truthyAndFalsy,
  newNumber: truthyAndFalsy,
});

describe('lineTemplates', () => {
  it('should only cover templates that exist in the defaults', () => {
    Object.keys(lineTemplates).forEach(key => expect(defaultTemplates[key]).toBeDefined());
  });

  it.each([
    ['generic-line', lineParams],
    ['line-by-line-numbers', numberParams],
  ])('should render %s exactly as Hogan does for every combination of values', (key, paramsList) => {
    const mismatches = paramsList.filter(params => lineTemplates[key](params) !== defaultTemplates[key].render(params));

    expect(paramsList.length).toBeGreaterThan(60);
    expect(mismatches).toEqual([]);
  });

  it('should render as Hogan does when keys are missing or extra', () => {
    const params = { type: 'd2h-cntx', unused: 'x', line: { content: 'a' }, file: { language: 'ts' } };

    expect(lineTemplates['generic-line'](params)).toBe(defaultTemplates['generic-line'].render(params));
    expect(lineTemplates['line-by-line-numbers']({})).toBe(defaultTemplates['line-by-line-numbers'].render({}));
  });

  it.each([
    ['an object', { a: 1 }],
    ['an array', ['a']],
    ['a function', () => 'a'],
  ])('should leave %s to Hogan', (_name, value) => {
    expect(lineTemplates['generic-line']({ type: 'd2h-cntx', content: value })).toBeUndefined();
    expect(lineTemplates['line-by-line-numbers']({ oldNumber: value })).toBeUndefined();
  });
});

describe('HoganJsUtils.render with line templates', () => {
  const params = { type: 'd2h-ins', lineClass: 'l', contentClass: 'c', prefix: '+', content: 'x', lineNumber: '1' };

  it('should render the default line template as Hogan does', () => {
    expect(new HoganJsUtils({}).render('generic', 'line', params)).toBe(
      defaultTemplates['generic-line'].render(params),
    );
  });

  it('should render a raw template that replaces the default one', () => {
    const utils = new HoganJsUtils({ rawTemplates: { 'generic-line': 'custom {{content}}' } });

    expect(utils.render('generic', 'line', params)).toBe('custom x');
  });

  it('should render a compiled template that replaces the default one', () => {
    const compiled = HoganJsUtils.compile('compiled {{prefix}}');
    const utils = new HoganJsUtils({ compiledTemplates: { 'line-by-line-numbers': compiled } });

    expect(utils.render('line-by-line', 'numbers', { prefix: '+' })).toBe('compiled +');
  });

  it('should let Hogan render values it treats in its own way, such as lambdas', () => {
    const lambdaParams = { ...params, content: () => 'from a lambda' };

    expect(new HoganJsUtils({}).render('generic', 'line', lambdaParams)).toBe(
      defaultTemplates['generic-line'].render(lambdaParams),
    );
    expect(new HoganJsUtils({}).render('generic', 'line', lambdaParams)).toContain('from a lambda');
  });

  it('should render with Hogan when an indent is given', () => {
    expect(new HoganJsUtils({}).render('generic', 'line', params, undefined, '  ')).toBe(
      defaultTemplates['generic-line'].render(params, undefined, '  '),
    );
  });

  it('should keep the error for a missing template', () => {
    expect(() => new HoganJsUtils({}).render('generic', 'nope', params)).toThrow(
      "Could not find template to render 'generic-nope'",
    );
  });
});
