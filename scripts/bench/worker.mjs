// Times one operation of one build on one input, in a process of its own, and prints the median in ms as JSON.
// usage: node --expose-gc worker.mjs <lib entry> <input name> <parse|html> <runs>
import { createRequire } from 'node:module';

import { buildInput } from './inputs.mjs';

const [libEntry, inputName, operation, runsArgument] = process.argv.slice(2);
const runs = Number(runsArgument);
if (!libEntry || !inputName || !['parse', 'html'].includes(operation) || !(runs > 0)) {
  console.error('usage: node --expose-gc worker.mjs <lib entry> <input name> <parse|html> <runs>');
  process.exit(2);
}

const { parse, html } = createRequire(import.meta.url)(libEntry);
const input = buildInput(inputName);
const work = operation === 'parse' ? () => parse(input) : () => html(input, { drawFileList: false });

work();
const times = [];
for (let run = 0; run < runs; run++) {
  globalThis.gc?.();
  const start = process.hrtime.bigint();
  work();
  times.push(Number(process.hrtime.bigint() - start) / 1e6);
}
times.sort((a, b) => a - b);
console.log(JSON.stringify({ median: times[Math.floor(times.length / 2)] }));
