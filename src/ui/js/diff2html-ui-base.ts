import { getLanguage, mergeStreams, nodeStream, selectHunkLines, splitHighlightedLines } from './highlight.js-helpers';
import { collectHighlightHunks, isBlankCodeLine, shouldHighlightHunks } from './highlight-hunks';

import { html, Diff2HtmlConfig, defaultDiff2HtmlConfig } from '../../diff2html';
import { DiffFile } from '../../types';
import { HLJSApi } from 'highlight.js';

export interface Diff2HtmlUIConfig extends Diff2HtmlConfig {
  synchronisedScroll?: boolean;
  highlight?: boolean;
  highlightMultiline?: boolean;
  fileListToggle?: boolean;
  fileListStartVisible?: boolean;
  highlightLanguages?: Map<string, string>;
  /**
   * @deprecated since version 3.1.0
   * Smart selection is now enabled by default with vanilla CSS
   */
  smartSelection?: boolean;
  fileContentToggle?: boolean;
  stickyFileHeaders?: boolean;
}

export const defaultDiff2HtmlUIConfig = {
  ...defaultDiff2HtmlConfig,
  synchronisedScroll: true,
  highlight: true,
  fileListToggle: true,
  fileListStartVisible: false,
  highlightLanguages: new Map<string, string>(),
  /**
   * @deprecated since version 3.1.0
   * Smart selection is now enabled by default with vanilla CSS
   */
  smartSelection: true,
  fileContentToggle: true,
  stickyFileHeaders: true,
};

export class Diff2HtmlUI {
  readonly config: typeof defaultDiff2HtmlUIConfig & Pick<Diff2HtmlUIConfig, 'highlightMultiline'>;
  readonly diffHtml: string;
  readonly targetElement: HTMLElement;
  readonly hljs: HLJSApi | null = null;

  currentSelectionColumnId = -1;
  private readonly syntaxNodes = new WeakSet<Node>();

  constructor(target: HTMLElement, diffInput?: string | DiffFile[], config: Diff2HtmlUIConfig = {}, hljs?: HLJSApi) {
    this.config = { ...defaultDiff2HtmlUIConfig, ...config };
    this.diffHtml = diffInput !== undefined ? html(diffInput, this.config) : target.innerHTML;
    this.targetElement = target;
    if (hljs !== undefined) this.hljs = hljs;
  }

  draw(): void {
    this.targetElement.innerHTML = this.diffHtml;
    if (this.config.synchronisedScroll) this.synchronisedScroll();
    if (this.config.highlight) this.highlightCode();
    if (this.config.fileListToggle) this.fileListToggle(this.config.fileListStartVisible);
    if (this.config.fileContentToggle) this.fileContentToggle();
    if (this.config.stickyFileHeaders) this.stickyFileHeaders();
  }

  synchronisedScroll(): void {
    this.targetElement.querySelectorAll('.d2h-file-wrapper').forEach(wrapper => {
      const [left, right] = Array<Element>().slice.call(wrapper.querySelectorAll('.d2h-file-side-diff'));

      if (left === undefined || right === undefined) return;

      const onScroll = (event: Event): void => {
        if (event === null || event.target === null) return;

        if (event.target === left) {
          right.scrollTop = left.scrollTop;
          right.scrollLeft = left.scrollLeft;
        } else {
          left.scrollTop = right.scrollTop;
          left.scrollLeft = right.scrollLeft;
        }
      };
      left.addEventListener('scroll', onScroll);
      right.addEventListener('scroll', onScroll);
    });
  }

  fileListToggle(startVisible: boolean): void {
    const showBtn: HTMLElement | null = this.targetElement.querySelector('.d2h-show');
    const hideBtn: HTMLElement | null = this.targetElement.querySelector('.d2h-hide');
    const fileList: HTMLElement | null = this.targetElement.querySelector('.d2h-file-list');

    if (showBtn === null || hideBtn === null || fileList === null) return;

    const show: () => void = () => {
      showBtn.style.display = 'none';
      hideBtn.style.display = 'inline';
      fileList.style.display = 'block';
    };

    const hide: () => void = () => {
      showBtn.style.display = 'inline';
      hideBtn.style.display = 'none';
      fileList.style.display = 'none';
    };

    showBtn.addEventListener('click', () => show());
    hideBtn.addEventListener('click', () => hide());

    const hashTag = this.getHashTag();
    if (hashTag === 'files-summary-show') show();
    else if (hashTag === 'files-summary-hide') hide();
    else if (startVisible) show();
    else hide();
  }

  fileContentToggle(): void {
    this.targetElement.querySelectorAll<HTMLElement>('.d2h-file-collapse').forEach(fileContentToggleBtn => {
      fileContentToggleBtn.style.display = 'flex';

      const toggleFileContents: (selector: string) => void = selector => {
        const fileContents: HTMLElement | null | undefined = fileContentToggleBtn
          .closest('.d2h-file-wrapper')
          ?.querySelector(selector);

        if (fileContents !== null && fileContents !== undefined) {
          fileContentToggleBtn.classList.toggle('d2h-selected');
          fileContents.classList.toggle('d2h-d-none');
        }
      };

      const toggleHandler: (e: Event) => void = e => {
        if (fileContentToggleBtn === e.target) return;

        toggleFileContents('.d2h-file-diff');
        toggleFileContents('.d2h-files-diff');
      };

      fileContentToggleBtn.addEventListener('click', e => toggleHandler(e));
    });
  }

  highlightCode(): void {
    const hljs = this.hljs;
    if (hljs === null) {
      throw new Error('Missing a `highlight.js` implementation. Please provide one when instantiating Diff2HtmlUI.');
    }

    // Collect all the diff files and execute the highlight on their lines
    const files = this.targetElement.querySelectorAll('.d2h-file-wrapper');
    files.forEach(file => {
      const language = file.getAttribute('data-lang');

      if (!(this.config.highlightLanguages instanceof Map)) {
        this.config.highlightLanguages = new Map(Object.entries(this.config.highlightLanguages));
      }

      let hljsLanguage =
        language && this.config.highlightLanguages.has(language)
          ? this.config.highlightLanguages.get(language)!
          : language
            ? getLanguage(language)
            : 'plaintext';

      // Fallback to plaintext in case language is not loaded
      if (hljs.getLanguage(hljsLanguage) === undefined) {
        hljsLanguage = 'plaintext';
      }

      const codeLines = file.querySelectorAll('.d2h-code-line-ctn');
      const hunks = shouldHighlightHunks(this.config.highlightMultiline, codeLines.length)
        ? collectHighlightHunks(file, codeLines.length)
        : null;
      const template = file.ownerDocument.createElement('template');
      const options = { language: hljsLanguage, ignoreIllegals: true };
      const highlight = (text: string) => {
        const result = hljs.highlight(text, options);
        return result.language && /[\t\n\f\r ]/.test(result.language) ? null : result;
      };
      const parse = (value: string, text: string): boolean => {
        template.innerHTML = value;
        return template.content.textContent === text;
      };
      const syntaxEvents = () => {
        const events = nodeStream(template.content);
        return events.some(({ event, node }) => event === 'start' && !isSyntaxSpan(node)) ? null : events;
      };
      const highlightSide = (lines: string[]) => {
        const result = highlight(lines.join('\n'));
        if (result === null) return null;
        template.innerHTML = result.value;
        const events = syntaxEvents();
        if (events === null) return null;
        const split = splitHighlightedLines(lines, template.content.textContent!, events);
        return split?.map((events, i) => ({ events, text: lines[i], language: result.language })) ?? null;
      };
      const prepare = (target: Element, result: NonNullable<ReturnType<typeof highlightSide>>[number]) => {
        if (isBlankCodeLine(target)) return null;
        const fragment = mergeStreams(target, result.events, result.text, this.syntaxNodes);
        return { target, fragment, language: result.language };
      };
      const apply = (prepared: ReturnType<typeof prepare>): void => {
        if (prepared === null) return;
        const { target, fragment, language } = prepared;
        target.replaceChildren(fragment);
        markHighlighted(target, language);
      };
      const highlightLine = (target: Element): void => {
        const first = target.firstChild;
        const plain = first?.nodeType === 3 && first === target.lastChild;
        if (!plain && isBlankCodeLine(target)) return;
        const text = plain ? first.nodeValue! : target.textContent!;
        if (text.startsWith(' ') && isEofMarker(target)) return;
        const result = highlight(text);
        if (result === null) return;
        if (!parse(result.value, text)) return;
        if (plain) {
          // For a plain source line the validated output already is the final token tree.
          if (!nonSyntaxMarkup.test(result.value)) ownCanonicalSpans(template.content, this.syntaxNodes);
          else if (!ownSyntaxSpans(template.content, this.syntaxNodes)) return;
          apply({ target, fragment: template.content, language: result.language });
        } else {
          const events = syntaxEvents();
          if (events !== null) apply(prepare(target, { events, text, language: result.language }));
        }
      };

      if (hunks === null) {
        codeLines.forEach(highlightLine);
        return;
      }
      for (const sides of hunks) {
        const selected = selectHunkLines(sides, line => line.textContent!, highlightSide);
        if (selected === null || selected === 'over-budget') {
          new Set(sides[0].concat(sides[1])).forEach(highlightLine);
        } else Array.from(selected, ([target, result]) => prepare(target, result)).forEach(apply);
      }
    });
  }

  stickyFileHeaders(): void {
    this.targetElement.querySelectorAll('.d2h-file-header').forEach(header => {
      header.classList.add('d2h-sticky-header');
    });
  }

  /**
   * @deprecated since version 3.1.0
   */
  smartSelection(): void {
    console.warn('Smart selection is now enabled by default with CSS. No need to call this method anymore.');
  }

  private getHashTag(): string | null {
    const docUrl = document.URL;
    const hashTagIndex = docUrl.indexOf('#');

    let hashTag = null;
    if (hashTagIndex !== -1) {
      hashTag = docUrl.substr(hashTagIndex + 1);
    }

    return hashTag;
  }
}

// Canonical engine HTML uses only text and spans with one quoted class attribute.
const nonSyntaxMarkup = /<(?!\/span>|span class="[^"<]*">)/;

function ownCanonicalSpans(root: ParentNode, emitted: WeakSet<Node>): void {
  for (let span = root.firstElementChild; span !== null; span = span.nextElementSibling) {
    emitted.add(span);
    ownCanonicalSpans(span, emitted);
  }
}

function markHighlighted(target: Element, language?: string): void {
  if (language) target.classList.add('hljs', language);
  else target.classList.add('hljs');
}

function ownSyntaxSpans(root: Node, emitted: WeakSet<Node>): boolean {
  for (let child = root.firstChild; child !== null; child = child.nextSibling) {
    if (child.nodeType === 3) continue;
    if (!isSyntaxSpan(child) || !ownSyntaxSpans(child, emitted)) return false;
    emitted.add(child);
  }
  return true;
}

function isEofMarker(target: Element): boolean {
  const prefix = target.previousElementSibling;
  const cell = target.parentElement?.parentElement;
  return (
    prefix?.classList.contains('d2h-code-line-prefix') === true &&
    prefix.textContent === '\\' &&
    cell?.classList.contains('d2h-cntx') === true &&
    cell.previousElementSibling?.textContent?.trim() === ''
  );
}

function isSyntaxSpan(node: Node): boolean {
  if (node.nodeType !== 1) return false;
  const element = node as Element;
  return (
    element.namespaceURI === 'http://www.w3.org/1999/xhtml' &&
    element.localName === 'span' &&
    element.attributes.length === 1 &&
    element.hasAttribute('class')
  );
}
