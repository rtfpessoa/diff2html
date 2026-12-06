import { Diff2HtmlUI, defaultDiff2HtmlUIConfig, Diff2HtmlUIConfig } from '../../../../src/ui/js/diff2html-ui-slim';

import '../../../main';
import '../../../main.css';
import './github-highlights.css';
import '../../../../src/ui/css/diff2html.css';
import './demo.css';
import exampleDiff from './example-diff.json';
import { colorSchemeToCss } from '../../../../src/render-utils';
import { ColorSchemeType } from '../../../../src/types';

/*
 * Example URLs:
 *
 * https://github.com/rtfpessoa/diff2html/commit/7d02e67f3b3386ac5d804f974d025cd7a1165839
 * https://github.com/rtfpessoa/diff2html/pull/106
 *
 * https://gitlab.com/gitlab-org/gitlab-ce/commit/4e963fed42ad518caa7353d361a38a1250c99c41
 * https://gitlab.com/gitlab-org/gitlab-ce/merge_requests/6763
 *
 * https://bitbucket.org/atlassian/amps/commits/52c38116f12475f75af4a147b7a7685478b83eca
 * https://bitbucket.org/atlassian/amps/pull-requests/236
 */

type URLParams = {
  diff?: string;
  diffTooBigMessage?: string;
  [key: string]: string | boolean | number | Map<string, string> | undefined;
};

type DemoConfig = Diff2HtmlUIConfig & { fileViewer?: boolean };

const searchParam = 'diff';
const maxViewerFileDiffLines = 5000;
const multilineExampleInput = 'example:multiline-highlighting';
const multilineExampleDiff = exampleDiff.lines.join('\n');

// Preserve the full last field, including any extra '=' or '?' in its value.
function getLastRawParameter(name: string): string | undefined {
  return window.location.search
    .slice(1)
    .split('&')
    .filter(param => param.split('=', 1)[0] === name)
    .pop();
}

function getSavedDiff(): string | undefined {
  const rawField = getLastRawParameter(searchParam);
  if (!rawField?.startsWith(`${searchParam}=`)) return undefined;
  const value = rawField.slice(searchParam.length + 1);
  if (!/^(?:(?:https?|ftp)%3a)?%2f%2f/i.test(value)) return value;
  try {
    // Decode only the encoded outer field; literal legacy links keep their inner escaping.
    return decodeURIComponent(value);
  } catch (_ignore) {
    return value;
  }
}

function getParamsFromSearch(search: string): URLParams {
  try {
    return search
      .split('?')[1]
      .split('&')
      .reduce((urlParams, e) => {
        const values = e.split('=');
        return {
          ...urlParams,
          [values[0]]: values[1],
        };
      }, {});
  } catch (_ignore) {
    return {};
  }
}

function validateUrl(url: string): boolean {
  return /^(?:(?:https?|ftp):)?\/\/(?:\S+(?::\S*)?@)?(?:(?!(?:10|127)(?:\.\d{1,3}){3})(?!(?:169\.254|192\.168)(?:\.\d{1,3}){2})(?!172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2})(?:[1-9]\d?|1\d\d|2[01]\d|22[0-3])(?:\.(?:1?\d{1,2}|2[0-4]\d|25[0-5])){2}\.(?:[1-9]\d?|1\d\d|2[0-4]\d|25[0-4])|(?:[\da-z\u00a1-\uffff]-*)*[\da-z\u00a1-\uffff]+(?:\.(?:[\da-z\u00a1-\uffff]-*)*[\da-z\u00a1-\uffff]+)*\.[a-z\u00a1-\uffff]{2,}.?)(?::\d{2,5})?(?:[#/?]\S*)?$/i.test(
    url,
  );
}

type Request = {
  url: string;
  headers: Headers;
};

function prepareRequest(url: string): Request {
  if (!validateUrl(url)) throw new Error('Invalid url provided!');

  let fetchUrl;
  const headers = new Headers();

  const githubCommitUrl =
    /^https?:\/\/(?:www\.)?github\.com\/(.*?)\/(.*?)\/commit\/(.*?)(?:\.diff)?(?:\.patch)?(?:\/.*)?$/;
  const githubPrUrl = /^https?:\/\/(?:www\.)?github\.com\/(.*?)\/(.*?)\/pull\/(.*?)(?:\.diff)?(?:\.patch)?(?:\/.*)?$/;

  const gitlabCommitUrl =
    /^https?:\/\/(?:www\.)?gitlab\.com\/(.*?)\/(.*?)\/commit\/(.*?)(?:\.diff)?(?:\.patch)?(?:\/.*)?$/;
  const gitlabPrUrl =
    /^https?:\/\/(?:www\.)?gitlab\.com\/(.*?)\/(.*?)\/merge_requests\/(.*?)(?:\.diff)?(?:\.patch)?(?:\/.*)?$/;

  const bitbucketCommitUrl = /^https?:\/\/(?:www\.)?bitbucket\.org\/(.*?)\/(.*?)\/commits\/(.*?)(?:\/raw)?(?:\/.*)?$/;
  const bitbucketPrUrl = /^https?:\/\/(?:www\.)?bitbucket\.org\/(.*?)\/(.*?)\/pull-requests\/(.*?)(?:\/.*)?$/;

  function gitLabUrlGen(userName: string, projectName: string, type: string, value: string): string {
    return (
      'https://crossorigin.me/https://gitlab.com/' + userName + '/' + projectName + '/' + type + '/' + value + '.diff'
    );
  }

  function gitHubUrlGen(userName: string, projectName: string, type: string, value: string): string {
    headers.append('Accept', 'application/vnd.github.v3.diff');
    return 'https://api.github.com/repos/' + userName + '/' + projectName + '/' + type + '/' + value;
  }

  function bitbucketUrlGen(userName: string, projectName: string, type: string, value: string): string {
    const baseUrl = 'https://bitbucket.org/api/2.0/repositories/';
    if (type === 'pullrequests') {
      return baseUrl + userName + '/' + projectName + '/pullrequests/' + value + '/diff';
    }
    return baseUrl + userName + '/' + projectName + '/diff/' + value;
  }

  let values;
  if ((values = githubCommitUrl.exec(url))) {
    fetchUrl = gitHubUrlGen(values[1], values[2], 'commits', values[3]);
  } else if ((values = githubPrUrl.exec(url))) {
    fetchUrl = gitHubUrlGen(values[1], values[2], 'pulls', values[3]);
  } else if ((values = gitlabCommitUrl.exec(url))) {
    fetchUrl = gitLabUrlGen(values[1], values[2], 'commit', values[3]);
  } else if ((values = gitlabPrUrl.exec(url))) {
    fetchUrl = gitLabUrlGen(values[1], values[2], 'merge_requests', values[3]);
  } else if ((values = bitbucketCommitUrl.exec(url))) {
    fetchUrl = bitbucketUrlGen(values[1], values[2], 'commit', values[3]);
  } else if ((values = bitbucketPrUrl.exec(url))) {
    fetchUrl = bitbucketUrlGen(values[1], values[2], 'pullrequests', values[3]);
  } else {
    fetchUrl = url;
  }

  return {
    url: fetchUrl,
    headers: headers,
  };
}

function getConfiguration(urlParams: URLParams): DemoConfig {
  // Read the strict toggles only from full raw fields; the guard limit is set by the demo.
  const { diff, diffTooBigMessage, highlightMultiline, fileViewer, maxFileDiffLines, ...urlParamsRest } = urlParams;

  const defaultColorScheme: ColorSchemeType =
    window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
      ? ColorSchemeType.DARK
      : ColorSchemeType.LIGHT;

  const config: URLParams = {
    ...defaultDiff2HtmlUIConfig,
    colorScheme: defaultColorScheme,
    ...urlParamsRest,
  };

  const wrapLines = getLastRawParameter('wrapLines') === 'wrapLines=true';
  const multilineParameter = getLastRawParameter('highlightMultiline');
  if (multilineParameter !== undefined) config.highlightMultiline = multilineParameter !== 'highlightMultiline=false';
  const viewerParameter = getLastRawParameter('fileViewer');
  if (viewerParameter === 'fileViewer=true' || viewerParameter === 'fileViewer=false') {
    config.fileViewer = viewerParameter === 'fileViewer=true';
  }

  return Object.entries(config).reduce((object, [k, v]) => {
    if (k === 'wrapLines') return { ...object, wrapLines };
    if (k === 'highlightMultiline' || k === 'fileViewer') return { ...object, [k]: v === true };
    if (k === 'drawFileList') {
      if (v === 'false' || v === '0' || v === false || v === 0) return { ...object, drawFileList: false };
      if (v === 'true' || v === '1' || v === true || v === 1) return { ...object, drawFileList: true };
    }
    const newObject = !Number.isNaN(Number(v))
      ? { [k]: Number(v) }
      : v === 'true' || v === 'false'
        ? { [k]: v === 'true' }
        : { [k]: v };
    return { ...object, ...newObject };
  }, {});
}

async function getDiff(request: Request): Promise<string> {
  const result = await fetch(request.url, {
    method: 'GET',
    headers: request.headers,
    mode: 'cors',
    cache: 'default',
  });
  return result.text();
}

function draw(diffString: string, config: DemoConfig, elements: Elements): void {
  const { fileViewer, ...uiConfig } = config;
  const target = elements.structure.diffTarget;
  if (fileViewer === true) {
    setBodyColorScheme(uiConfig.colorScheme ?? defaultDiff2HtmlUIConfig.colorScheme);
    Diff2HtmlUI.mountFileViewer(target, diffString, { ...uiConfig, maxFileDiffLines: maxViewerFileDiffLines });
    return;
  }

  const diff2htmlUi = new Diff2HtmlUI(target, diffString, uiConfig);

  setBodyColorScheme(diff2htmlUi.config.colorScheme);

  diff2htmlUi.draw();
}

function setBodyColorScheme(colorScheme: ColorSchemeType): void {
  document.body.className = colorSchemeToCss(colorScheme);
}

function updateBrowserUrl(config: DemoConfig, newDiffUrl: string): void {
  // Keep simple links and the example token literal, but keep nested query fields inside diff.
  const diffValue = /[?&#=+%\s]/.test(newDiffUrl) ? encodeURIComponent(newDiffUrl) : newDiffUrl;
  const paramString = Object.entries(config)
    .map(([k, v]) => k + '=' + v)
    .join('&');
  const newPageUrl =
    window.location.protocol +
    '//' +
    window.location.host +
    window.location.pathname +
    '?' +
    paramString +
    '&' +
    searchParam +
    '=' +
    diffValue;
  window.history.pushState({ path: newPageUrl }, '', newPageUrl);
}

type Elements = {
  structure: {
    diffTarget: HTMLElement;
  };
  url: {
    input: HTMLInputElement;
    button: HTMLElement;
    multilineExample: HTMLElement;
  };
  options: {
    outputFormat: HTMLInputElement;
    colorScheme: HTMLInputElement;
    matching: HTMLInputElement;
    wordsThreshold: HTMLInputElement;
    matchingMaxComparisons: HTMLInputElement;
  };
  checkboxes: {
    fileViewer: HTMLInputElement;
    drawFileList: HTMLInputElement;
    wrapLines: HTMLInputElement;
    showInvisibles: HTMLInputElement;
    highlightMultiline: HTMLInputElement;
  };
};

function isHTMLInputElement(arg?: unknown): arg is HTMLInputElement {
  return arg !== null && (arg as HTMLInputElement)?.value !== undefined;
}

function getHTMLInputElementById(id: string): HTMLInputElement {
  const element = document.getElementById(id);

  if (!isHTMLInputElement(element)) {
    throw new Error(`Could not find html input element with id '${id}'`);
  }

  return element;
}

function getHTMLElementById(id: string): HTMLElement {
  const element = document.getElementById(id);

  if (element === null) {
    throw new Error(`Could not find html element with id '${id}'`);
  }

  return element;
}

document.addEventListener('DOMContentLoaded', async () => {
  // Improves browser compatibility
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require('whatwg-fetch');

  const elements: Elements = {
    structure: {
      diffTarget: getHTMLElementById('url-diff-container'),
    },
    url: {
      input: getHTMLInputElementById('url'),
      button: getHTMLElementById('url-btn'),
      multilineExample: getHTMLElementById('multiline-example-btn'),
    },
    options: {
      outputFormat: getHTMLInputElementById('diff-url-options-output-format'),
      colorScheme: getHTMLInputElementById('diff-url-options-color-scheme'),
      matching: getHTMLInputElementById('diff-url-options-matching'),
      wordsThreshold: getHTMLInputElementById('diff-url-options-match-words-threshold'),
      matchingMaxComparisons: getHTMLInputElementById('diff-url-options-matching-max-comparisons'),
    },
    checkboxes: {
      fileViewer: getHTMLInputElementById('diff-url-options-file-viewer'),
      drawFileList: getHTMLInputElementById('diff-url-options-show-files'),
      wrapLines: getHTMLInputElementById('diff-url-options-wrap-lines'),
      showInvisibles: getHTMLInputElementById('diff-url-options-show-invisibles'),
      highlightMultiline: getHTMLInputElementById('diff-url-options-highlight-multiline'),
    },
  };

  let latestRequestId = 0;
  const drawAndUpdateUrl = async (diffUrl: string, config: DemoConfig, updateUrlOnStart = false): Promise<void> => {
    const requestId = ++latestRequestId;
    // Options update the URL immediately; Load leaves it alone until the fetch succeeds.
    if (updateUrlOnStart) updateBrowserUrl(config, diffUrl);

    let diffString: string;
    try {
      diffString = diffUrl === multilineExampleInput ? multilineExampleDiff : await getDiff(prepareRequest(diffUrl));
    } catch (error) {
      if (requestId === latestRequestId) console.error('Failed to retrieve diff', error);
      return;
    }

    if (requestId !== latestRequestId) return;
    if (!updateUrlOnStart) updateBrowserUrl(config, diffUrl);
    draw(diffString, config, elements);
  };

  elements.url.input.value = getSavedDiff() || multilineExampleInput;
  let config = getConfiguration(getParamsFromSearch(window.location.search));

  // Update HTML inputs from any changes in URL
  if (config.outputFormat) elements.options.outputFormat.value = config.outputFormat;
  if (config.colorScheme) elements.options.colorScheme.value = config.colorScheme;
  elements.checkboxes.fileViewer.checked = config.fileViewer === true;
  elements.checkboxes.drawFileList.disabled = config.fileViewer === true;
  elements.checkboxes.drawFileList.checked = Boolean(config.drawFileList);
  elements.checkboxes.wrapLines.checked = config.wrapLines === true;
  elements.checkboxes.showInvisibles.checked = config.showInvisibles === true;
  elements.checkboxes.highlightMultiline.checked = config.highlightMultiline !== false;
  if (config.matching) elements.options.matching.value = config.matching;
  if (config.matchWordsThreshold) elements.options.wordsThreshold.value = config.matchWordsThreshold.toString();
  if (config.matchingMaxComparisons)
    elements.options.matchingMaxComparisons.value = config.matchingMaxComparisons.toString();

  Object.entries(elements.options).forEach(([option, element]) =>
    element.addEventListener('change', () => {
      config = { ...config, [option]: element.value };
      drawAndUpdateUrl(elements.url.input.value, config, true);
    }),
  );

  Object.entries(elements.checkboxes).forEach(([option, checkbox]) =>
    checkbox.addEventListener('change', () => {
      config = { ...config, [option]: checkbox.checked };
      if (option === 'fileViewer') elements.checkboxes.drawFileList.disabled = checkbox.checked;
      drawAndUpdateUrl(elements.url.input.value, config, true);
    }),
  );

  elements.url.button.addEventListener('click', e => {
    e.preventDefault();
    drawAndUpdateUrl(elements.url.input.value, config);
  });

  elements.url.multilineExample.addEventListener('click', () => {
    elements.url.input.value = multilineExampleInput;
    drawAndUpdateUrl(multilineExampleInput, config);
  });

  return drawAndUpdateUrl(elements.url.input.value, config);
});
