type HunkSides = [Element[], Element[]];
type Layout = 'unified' | 'split' | 'wrapped';

const hunkHeader = /^@@\s+-(\d+)(?:,\d+)?\s+\+(\d+)(?:,\d+)?\s+@@(?:\s|$)/;
const tableBody = '> .d2h-code-wrapper > table.d2h-diff-table > tbody.d2h-diff-tbody';

const maxFileCodeContainers = 4096;

export function shouldHighlightHunks(option: boolean | undefined, codeLineCount: number): boolean {
  return option !== false && codeLineCount <= maxFileCodeContainers;
}

export function collectHighlightHunks(file: Element, codeLineCount: number): HunkSides[] | null {
  const unified = file.querySelectorAll(`:scope > .d2h-file-diff ${tableBody}`);
  const wrapped = file.querySelectorAll(`:scope > .d2h-files-diff.d2h-wrap-lines ${tableBody}`);
  const split = file.querySelectorAll(`:scope > .d2h-files-diff > .d2h-file-side-diff ${tableBody}`);
  const layout: Layout = unified.length === 1 ? 'unified' : wrapped.length === 1 ? 'wrapped' : 'split';
  const bodies = layout === 'unified' ? unified : layout === 'wrapped' ? wrapped : split;
  if (
    bodies.length !== (layout === 'split' ? 2 : 1) ||
    bodies.length !== unified.length + wrapped.length + split.length
  ) {
    return null;
  }

  const numberClass = layout === 'unified' ? 'd2h-code-linenumber' : 'd2h-code-side-linenumber';
  const contentClass = layout === 'unified' ? 'd2h-code-line' : 'd2h-code-side-line';
  const hunks: { starts: number[]; sides: HunkSides }[] = [];
  let seen = 0;

  for (let bodyIndex = 0; bodyIndex < bodies.length; bodyIndex++) {
    const body = bodies[bodyIndex];
    let index = -1;
    for (let row = body.firstElementChild; row !== null; row = row.nextElementSibling) {
      if (row.tagName !== 'TR') return null;
      const cells = (row as HTMLTableRowElement).cells;
      if (cells[0]?.classList.contains('d2h-info')) {
        const header = infoHeader(cells, layout, numberClass, contentClass);
        if (header === null) return null;
        if (
          bodyIndex === 0 &&
          row === body.firstElementChild &&
          row.nextElementSibling === null &&
          header === 'File without changes'
        )
          continue;
        index++;
        if (bodyIndex === 0) {
          const starts = header.match(hunkHeader)?.slice(1).map(Number);
          if (!starts?.every(Number.isSafeInteger)) return null;
          hunks.push({ starts, sides: [[], []] });
        } else if (header !== '' || index >= hunks.length) return null;
        continue;
      }

      if (index < 0 || cells.length !== (layout === 'wrapped' ? 4 : 2)) return null;
      const { starts, sides } = hunks[index];
      for (let column = 0; column < cells.length; column += 2) {
        const number = cells[column];
        const code = cells[column + 1];
        if (!isCell(number) || !isCell(code)) return null;
        const numbers = readNumbers(number, layout);
        const content = code.firstElementChild;
        if (!numbers || !content || content.nextElementSibling !== null) return null;
        const prefix = content.firstElementChild;
        const target = prefix?.nextElementSibling;
        if (
          !prefix ||
          !target ||
          target.nextElementSibling !== null ||
          !isSpan(prefix, 'd2h-code-line-prefix') ||
          !isSpan(target, 'd2h-code-line-ctn')
        ) {
          return null;
        }
        seen++;

        const marker = prefix.textContent;
        const classes = code.className;
        const numberClasses = number.className;
        if (numbers[0] === '' && (numbers.length === 1 || numbers[1] === '')) {
          if (
            marker === '\\' &&
            target.textContent?.startsWith(' ') &&
            classes === 'd2h-cntx' &&
            numberClasses === `${numberClass} d2h-cntx` &&
            content.className === contentClass
          )
            continue;
          if (
            layout !== 'unified' &&
            classes === 'd2h-cntx d2h-emptyplaceholder' &&
            numberClasses === `${numberClass} d2h-code-side-emptyplaceholder ${classes}` &&
            content.className === `${contentClass} d2h-code-side-emptyplaceholder` &&
            marker === '\u00a0' &&
            isBlankCodeLine(target)
          )
            continue;
          return null;
        }
        const kind = marker === '+' ? 'd2h-ins' : marker === '-' ? 'd2h-del' : marker === '\u00a0' ? 'd2h-cntx' : '';
        if (
          !kind ||
          (classes !== kind && classes !== `${kind} d2h-change`) ||
          numberClasses !== `${numberClass} ${classes}` ||
          content.className !== contentClass
        )
          return null;
        const firstSide = layout === 'split' ? bodyIndex : column / 2;
        for (let i = 0; i < numbers.length; i++) {
          const side = firstSide + i;
          const belongs = marker !== (side === 0 ? '+' : '-');
          const value = numbers[i];
          if (belongs !== (value !== '')) return null;
          if (!belongs) continue;
          const expected = starts[side] + sides[side].length;
          if (!Number.isSafeInteger(expected) || value !== String(expected)) return null;
          sides[side].push(target);
        }
      }
    }
    if (bodyIndex === 1 && index + 1 !== hunks.length) return null;
  }
  return seen === codeLineCount ? hunks.map(hunk => hunk.sides) : null;
}

function isCell(cell: HTMLTableCellElement, className?: string, colSpan = 1): boolean {
  return (
    cell.tagName === 'TD' &&
    cell.rowSpan === 1 &&
    cell.colSpan === colSpan &&
    (className === undefined || cell.classList.contains(className))
  );
}

function isSpan(element: Element, className: string): boolean {
  return element.tagName === 'SPAN' && element.classList.contains(className);
}

export function isBlankCodeLine(target: Element): boolean {
  return target.childNodes.length === 1 && target.firstElementChild?.tagName === 'BR';
}

function readNumbers(cell: Element, layout: Layout): string[] | null {
  if (layout !== 'unified') return cell.children.length === 0 ? [cell.textContent!.trim()] : null;
  const old = cell.firstElementChild;
  const next = old?.nextElementSibling;
  if (
    !old ||
    !next ||
    next.nextElementSibling !== null ||
    old.tagName !== 'DIV' ||
    next.tagName !== 'DIV' ||
    !old.classList.contains('line-num1') ||
    !next.classList.contains('line-num2') ||
    old.children.length ||
    next.children.length
  )
    return null;
  return [old.textContent!.trim(), next.textContent!.trim()];
}

function infoHeader(
  cells: HTMLCollectionOf<HTMLTableCellElement>,
  layout: Layout,
  numberClass: string,
  contentClass: string,
): string | null {
  const last = cells[cells.length - 1];
  if (layout === 'wrapped') {
    if (cells.length !== 1 || !isCell(last, 'd2h-info', 4)) return null;
  } else if (
    !isCell(last, 'd2h-info') ||
    (cells.length !== 1 && (cells.length !== 2 || !isCell(cells[0], numberClass) || cells[0].childNodes.length !== 0))
  )
    return null;
  const header = last.firstElementChild;
  if (last.children.length !== 1 || !header?.classList.contains(contentClass)) return null;
  const text = header.textContent!.trim();
  return layout !== 'wrapped' && cells.length === 1 && text !== 'File without changes' ? null : text;
}
