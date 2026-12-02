import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [assetDir, mode] = process.argv.slice(2);
if (!assetDir || !['browser', 'serve'].includes(mode)) {
  throw new Error('Usage: node replay.mjs ASSET_DIR {browser|serve}');
}
const assets = resolve(assetDir);
const model = '/models/Xenova/all-MiniLM-L6-v2';
const querySha256 = '572915768dc59460edbc93fcdf6872714c1ec8d1694e4912bc7e089bc39290f7';
const queryFile = await readFile(new URL('../../queries/queries.jsonl', import.meta.url));
assert.equal(createHash('sha256').update(queryFile).digest('hex'), querySha256, 'Query file SHA-256 mismatch');
const queries = queryFile.toString('utf8')
  .trim().split('\n').slice(0, 10).map(line => JSON.parse(line).text);
assert.equal(queries.length, 10);

const files = new Map([
  ['/', [new URL('./index.html', import.meta.url), 'text/html; charset=utf-8']],
  ...[
    ['/transformers.js', 'text/javascript'],
    ['/ort-wasm-simd.wasm', 'application/wasm'],
    [`${model}/config.json`, 'application/json'],
    [`${model}/tokenizer.json`, 'application/json'],
    [`${model}/tokenizer_config.json`, 'application/json'],
    [`${model}/onnx/model_quantized.onnx`, 'application/octet-stream'],
  ].map(([path, type]) => [path, [resolve(assets, `.${path}`), type]]),
]);

const server = createServer(async (request, response) => {
  if (request.url === '/queries.json') {
    response.writeHead(200, {'Content-Type': 'application/json'}).end(JSON.stringify(queries));
    return;
  }
  const file = files.get(request.url);
  if (!file) {
    response.writeHead(404).end();
    return;
  }
  try {
    const [path, type] = file;
    const content = await readFile(path);
    response.writeHead(200, {'Content-Type': type}).end(content);
  } catch (error) {
    console.error(error);
    response.writeHead(500).end('Replay asset unavailable. Run prepare.sh first.');
  }
});
await once(server.listen(mode === 'serve' ? 8765 : 0, '127.0.0.1'), 'listening');
const url = `http://127.0.0.1:${server.address().port}/`;

if (mode === 'serve') {
  console.log(url);
} else {
  let expectedOutput;
  try {
    for (const [release, revision, version] of [
      ['1.56.1', '1495', '142.0.1'],
      ['1.64.1', '1555', '157.0'],
    ]) {
      const core = resolve(assets, `playwright-core-${release}`);
      const manifest = JSON.parse(await readFile(resolve(core, 'browsers.json'), 'utf8'));
      assert.equal(manifest.browsers.find(browser => browser.name === 'firefox').revision, revision);
      process.env.PLAYWRIGHT_BROWSERS_PATH = resolve(assets, 'browsers', release);
      const { firefox } = await import(pathToFileURL(resolve(core, 'index.mjs')));
      const browser = await firefox.launch();
      try {
        assert.equal(browser.version(), version);
        const page = await browser.newPage();
        await page.goto(url);
        await page.waitForFunction(() => typeof window.measureReplay === 'function');
        const result = await page.evaluate(() => window.measureReplay());
        assert.equal(result.crossOriginIsolated, false);
        assert.deepEqual(result.wasm, ['ort-wasm-simd.wasm']);
        assert.equal(result.embeddingSha256?.length, queries.length, 'Expected one embedding digest per query');
        expectedOutput ??= result.embeddingSha256;
        assert.deepEqual(result.embeddingSha256, expectedOutput, 'Query embeddings differ between Firefox builds');
        console.log(JSON.stringify({revision, version, ...result}));
      } finally {
        await browser.close();
      }
    }
  } finally {
    server.close();
  }
}
