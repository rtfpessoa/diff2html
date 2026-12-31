import HoganJsUtils from './hoganjs-utils';
import * as Rematch from './rematch';
import * as renderUtils from './render-utils';
import {
  DiffLine,
  LineType,
  DiffFile,
  DiffBlock,
  DiffLineContext,
  DiffLineDeleted,
  DiffLineInserted,
  DiffLineContent,
} from './types';
import { max } from './utils';

export interface SideBySideRendererConfig extends renderUtils.RenderConfig {
  renderNothingWhenEmpty?: boolean;
  matchingMaxComparisons?: number;
  maxLineSizeInBlockForComparison?: number;
}

export const defaultSideBySideRendererConfig = {
  ...renderUtils.defaultRenderConfig,
  renderNothingWhenEmpty: false,
  matchingMaxComparisons: 2500,
  maxLineSizeInBlockForComparison: 200,
};

const genericTemplatesPath = 'generic';
const baseTemplatesPath = 'side-by-side';
const iconsBaseTemplatesPath = 'icon';
const tagsBaseTemplatesPath = 'tag';

export default class SideBySideRenderer {
  private readonly hoganUtils: HoganJsUtils;
  private readonly config: typeof defaultSideBySideRendererConfig;
  // Highlighting work left in the current render(), which resets it; see renderUtils.newHighlightBudget
  private highlightBudget: renderUtils.HighlightBudget = { remaining: Infinity };

  constructor(hoganUtils: HoganJsUtils, config: SideBySideRendererConfig = {}) {
    this.hoganUtils = hoganUtils;
    this.config = { ...defaultSideBySideRendererConfig, ...config };
  }

  render(diffFiles: DiffFile[]): string {
    this.highlightBudget = renderUtils.newHighlightBudget(diffFiles, this.config);
    const fileHtmlIds = renderUtils.getHtmlIds(diffFiles);
    const diffsHtml = diffFiles
      .map((file, fileIndex) => {
        let diffs;
        if (file.blocks.length) {
          diffs = this.generateFileHtml(file, fileIndex);
        } else {
          diffs = this.generateEmptyDiff();
        }
        return this.makeFileDiffHtml(file, diffs, fileHtmlIds[fileIndex]);
      })
      .join('\n');
    // Direct calls to the public methods after this render are not limited, as before the budget existed.
    this.highlightBudget = { remaining: Infinity };

    return this.hoganUtils.render(genericTemplatesPath, 'wrapper', {
      colorScheme: renderUtils.colorSchemeToCss(this.config.colorScheme),
      content: diffsHtml,
    });
  }

  makeFileDiffHtml(file: DiffFile, diffs: FileHtml, fileHtmlId = renderUtils.getHtmlId(file)): string {
    if (this.config.renderNothingWhenEmpty && Array.isArray(file.blocks) && file.blocks.length === 0) return '';

    const fileDiffTemplate = this.hoganUtils.template(
      baseTemplatesPath,
      this.config.wrapLines === true ? 'wrapped-file-diff' : 'file-diff',
    );
    const filePathTemplate = this.hoganUtils.template(genericTemplatesPath, 'file-path');
    const fileIconTemplate = this.hoganUtils.template(iconsBaseTemplatesPath, 'file');
    const fileTagTemplate = this.hoganUtils.template(tagsBaseTemplatesPath, renderUtils.getFileIcon(file));

    return fileDiffTemplate.render({
      file: renderUtils.withLanguageName(file),
      fileHtmlId,
      diffs: diffs,
      filePath: filePathTemplate.render(
        {
          fileDiffName: renderUtils.filenameDiff(file),
        },
        {
          fileIcon: fileIconTemplate,
          fileTag: fileTagTemplate,
        },
      ),
    });
  }

  generateEmptyDiff(): FileHtml {
    if (this.config.wrapLines === true) {
      return { left: this.generateWrappedInfoHtml('File without changes'), right: '' };
    }

    return {
      right: '',
      left: this.hoganUtils.render(genericTemplatesPath, 'empty-diff', {
        contentClass: 'd2h-code-side-line',
        CSSLineClass: renderUtils.CSSLineClass,
      }),
    };
  }

  generateFileHtml(file: DiffFile, fileIndex = 0): FileHtml {
    const matcher = Rematch.newMatcherFn(
      Rematch.newDistanceFn(
        (e: DiffLine) => renderUtils.deconstructLine(e.content, file.isCombined, true, file.parentCount).content,
      ),
    );

    return file.blocks
      .map(block => {
        const fileHtml = {
          left: this.makeHeaderHtml(block.header, file, fileIndex),
          right: this.config.wrapLines === true ? '' : this.makeHeaderHtml(''),
        };

        this.applyLineGroupping(block).forEach(([contextLines, oldLines, newLines]) => {
          if (oldLines.length && newLines.length && !contextLines.length) {
            this.applyRematchMatching(oldLines, newLines, matcher).map(([oldLines, newLines]) => {
              const { left, right } = this.processChangedLines(file.isCombined, oldLines, newLines, file.parentCount);
              fileHtml.left += left;
              fileHtml.right += right;
            });
          } else if (contextLines.length) {
            contextLines.forEach(line => {
              const { prefix, content } = renderUtils.deconstructLine(
                line.content,
                file.isCombined,
                true,
                file.parentCount,
              );
              const { left, right } = this.generateLineHtml(
                {
                  type: renderUtils.CSSLineClass.CONTEXT,
                  prefix: prefix,
                  content: content,
                  number: line.oldNumber,
                },
                {
                  type: renderUtils.CSSLineClass.CONTEXT,
                  prefix: prefix,
                  content: content,
                  number: line.newNumber,
                },
              );
              fileHtml.left += left;
              fileHtml.right += right;
              this.appendNoNewlineHtml(fileHtml, line.noNewline, line.noNewline);
            });
          } else if (oldLines.length || newLines.length) {
            const { left, right } = this.processChangedLines(file.isCombined, oldLines, newLines, file.parentCount);
            fileHtml.left += left;
            fileHtml.right += right;
          } else {
            console.error('Unknown state reached while processing groups of lines', contextLines, oldLines, newLines);
          }
        });

        return fileHtml;
      })
      .reduce(
        (accomulated, html) => {
          return { left: accomulated.left + html.left, right: accomulated.right + html.right };
        },
        { left: '', right: '' },
      );
  }

  applyLineGroupping(block: DiffBlock): DiffLineGroups {
    const blockLinesGroups: DiffLineGroups = [];

    let oldLines: (DiffLineDeleted & DiffLineContent)[] = [];
    let newLines: (DiffLineInserted & DiffLineContent)[] = [];

    for (let i = 0; i < block.lines.length; i++) {
      const diffLine = block.lines[i];

      if (
        (diffLine.type !== LineType.INSERT && newLines.length) ||
        (diffLine.type === LineType.CONTEXT && oldLines.length > 0)
      ) {
        blockLinesGroups.push([[], oldLines, newLines]);
        oldLines = [];
        newLines = [];
      }

      if (diffLine.type === LineType.CONTEXT) {
        blockLinesGroups.push([[diffLine], [], []]);
      } else if (diffLine.type === LineType.INSERT && oldLines.length === 0) {
        blockLinesGroups.push([[], [], [diffLine]]);
      } else if (diffLine.type === LineType.INSERT && oldLines.length > 0) {
        newLines.push(diffLine);
      } else if (diffLine.type === LineType.DELETE) {
        oldLines.push(diffLine);
      }
    }

    if (oldLines.length || newLines.length) {
      blockLinesGroups.push([[], oldLines, newLines]);
    }

    return blockLinesGroups;
  }

  applyRematchMatching(
    oldLines: DiffLine[],
    newLines: DiffLine[],
    matcher: Rematch.MatcherFn<DiffLine>,
  ): DiffLine[][][] {
    const comparisons = oldLines.length * newLines.length;
    const maxLineSizeInBlock = max(oldLines.concat(newLines).map(elem => elem.content.length));
    const doMatching =
      comparisons < this.config.matchingMaxComparisons &&
      maxLineSizeInBlock < this.config.maxLineSizeInBlockForComparison &&
      (this.config.matching === 'lines' || this.config.matching === 'words');

    return doMatching ? matcher(oldLines, newLines) : [[oldLines, newLines]];
  }

  makeHeaderHtml(blockHeader: string, file?: DiffFile, fileIndex = 0): string {
    const content = renderUtils.blockHeaderHtml(blockHeader, this.config, file, fileIndex);
    if (this.config.wrapLines === true) return this.generateWrappedInfoHtml(content);

    return this.hoganUtils.render(genericTemplatesPath, 'block-header', {
      CSSLineClass: renderUtils.CSSLineClass,
      blockHeader: content,
      lineClass: 'd2h-code-side-linenumber',
      contentClass: 'd2h-code-side-line',
    });
  }

  processChangedLines(isCombined: boolean, oldLines: DiffLine[], newLines: DiffLine[], parentCount?: number): FileHtml {
    const fileHtml = {
      right: '',
      left: '',
    };

    const maxLinesNumber = Math.max(oldLines.length, newLines.length);
    for (let i = 0; i < maxLinesNumber; i++) {
      const oldLine = oldLines[i];
      const newLine = newLines[i];

      const diff =
        oldLine !== undefined && newLine !== undefined
          ? renderUtils.diffHighlight(
              oldLine.content,
              newLine.content,
              isCombined,
              this.config,
              this.highlightBudget,
              parentCount,
            )
          : undefined;

      const preparedOldLine =
        oldLine !== undefined
          ? {
              ...(diff !== undefined
                ? {
                    prefix: diff.oldLine.prefix,
                    content: diff.oldLine.content,
                    type: renderUtils.CSSLineClass.DELETE_CHANGES,
                  }
                : {
                    ...renderUtils.deconstructLine(oldLine.content, isCombined, true, parentCount),
                    type: renderUtils.toCSSClass(oldLine.type),
                  }),
              number: oldLine.oldNumber,
            }
          : undefined;

      const preparedNewLine =
        newLine !== undefined && newLine.newNumber !== undefined
          ? {
              ...(diff !== undefined
                ? {
                    prefix: diff.newLine.prefix,
                    content: diff.newLine.content,
                    type: renderUtils.CSSLineClass.INSERT_CHANGES,
                  }
                : {
                    ...renderUtils.deconstructLine(newLine.content, isCombined, true, parentCount),
                    type: renderUtils.toCSSClass(newLine.type),
                  }),
              number: newLine.newNumber,
            }
          : undefined;

      const { left, right } = this.generateLineHtml(preparedOldLine, preparedNewLine);
      fileHtml.left += left;
      fileHtml.right += right;
      this.appendNoNewlineHtml(fileHtml, oldLine?.noNewline, newLine?.noNewline);
    }

    return fileHtml;
  }

  private appendNoNewlineHtml(fileHtml: FileHtml, oldMarker?: string, newMarker?: string): void {
    if (oldMarker === undefined && newMarker === undefined) return;
    const { left, right } = this.generateLineHtml(
      oldMarker === undefined ? undefined : renderUtils.prepareNoNewlineMarker(oldMarker),
      newMarker === undefined ? undefined : renderUtils.prepareNoNewlineMarker(newMarker),
    );
    fileHtml.left += left;
    fileHtml.right += right;
  }

  generateLineHtml(oldLine?: DiffPreparedLine, newLine?: DiffPreparedLine): FileHtml {
    // Wrapped output accumulates whole rows in the left buffer rather than aligning two separate tables.
    if (this.config.wrapLines === true) return { left: this.generateWrappedLineHtml(oldLine, newLine), right: '' };

    return {
      left: this.generateSingleHtml(oldLine),
      right: this.generateSingleHtml(newLine),
    };
  }

  generateSingleHtml(line?: DiffPreparedLine): string {
    return this.hoganUtils.render(genericTemplatesPath, 'line', this.lineTemplateData(line));
  }

  private generateWrappedLineHtml(oldLine?: DiffPreparedLine, newLine?: DiffPreparedLine): string {
    return this.hoganUtils.render(baseTemplatesPath, 'wrapped-line', {
      sides: [this.lineTemplateData(oldLine), this.lineTemplateData(newLine)],
    });
  }

  private generateWrappedInfoHtml(content: string): string {
    return this.hoganUtils.render(baseTemplatesPath, 'wrapped-info', { content });
  }

  private lineTemplateData(line?: DiffPreparedLine) {
    const lineClass = 'd2h-code-side-linenumber';
    const contentClass = 'd2h-code-side-line';
    // A DiffFile can come from JSON, where the number may be null, which renders as nothing.
    const lineNumber = line?.number ?? undefined;

    return {
      type: line?.type || `${renderUtils.CSSLineClass.CONTEXT} d2h-emptyplaceholder`,
      lineClass: line !== undefined ? lineClass : `${lineClass} d2h-code-side-emptyplaceholder`,
      contentClass: line !== undefined ? contentClass : `${contentClass} d2h-code-side-emptyplaceholder`,
      prefix: line?.prefix === ' ' ? '&nbsp;' : line && renderUtils.escapeForHtml(line.prefix),
      content: line !== undefined ? renderUtils.renderLineContent(line.content, this.config.showInvisibles) : undefined,
      // The template inserts the number as HTML, so escape it like the other values a DiffFile holds.
      lineNumber: lineNumber === undefined ? undefined : renderUtils.escapeForHtml(String(lineNumber)),
    };
  }
}

type DiffLineGroups = [
  (DiffLineContext & DiffLineContent)[],
  (DiffLineDeleted & DiffLineContent)[],
  (DiffLineInserted & DiffLineContent)[],
][];

type DiffPreparedLine = {
  type: renderUtils.CSSLineClass;
  prefix: string;
  content: string;
  number?: number;
};

type FileHtml = {
  left: string;
  right: string;
};
