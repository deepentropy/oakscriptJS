#!/usr/bin/env node
// oakscript check <script.js> [options]: see `oakscript --help` and skills/oakscript/reference/check.md
// oakscript preview <script.js | indicator.json> [options]: a live chart of the indicator in the browser
const argv = process.argv.slice(2);
if (argv[0] === 'preview') {
  const { previewMain } = await import('../dist/esm/check/preview.js');
  const code = await previewMain(argv);
  if (code !== 0) process.exitCode = code;
} else {
  const { main } = await import('../dist/esm/check/node.js');
  process.exitCode = main(argv);
}
