import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'convert.mjs');

function run(env, preload) {
  return new Promise((resolve) => {
    const args = preload ? ['--import', preload, script] : [script];
    const child = spawn(process.execPath, args, { env: { ...process.env, ...env } });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (out += d));
    child.on('close', (code) => resolve({ code, out }));
  });
}

test('missing token fails before any network call', async () => {
  const r = await run({ APIFY_TOKEN: '', INPUT_URLS: 'https://arxiv.org/pdf/1706.03762' });
  assert.equal(r.code, 1);
  assert.match(r.out, /apify-token is required/);
});

test('invalid url fails', async () => {
  const r = await run({ APIFY_TOKEN: 'dummy', INPUT_URLS: 'not a url' });
  assert.equal(r.code, 1);
  assert.match(r.out, /not a valid URL/);
});

test('non-http url fails', async () => {
  const r = await run({ APIFY_TOKEN: 'dummy', INPUT_URLS: 'file:///etc/passwd' });
  assert.equal(r.code, 1);
  assert.match(r.out, /HTTP/);
});

test('bad ocr value fails', async () => {
  const r = await run({ APIFY_TOKEN: 'dummy', INPUT_URLS: 'https://example.com/a.pdf', INPUT_OCR: 'maybe' });
  assert.equal(r.code, 1);
  assert.match(r.out, /ocr must be/);
});

test('mocked successful run writes markdown and results', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pdfmd-'));
  const preload = path.join(dir, 'mock.mjs');
  const { writeFile } = await import('node:fs/promises');
  await writeFile(preload, [
    "const rows = [{ url: 'https://arxiv.org/pdf/1706.03762', fileName: '1706.03762.pdf', title: 'Attention', pageCount: 15, pagesConverted: 15, wordCount: 6000, markdown: '# Attention\\n\\nBody', charged: true }, { url: 'https://example.com/missing.pdf', error: 'Download failed', markdown: null, charged: false }];",
    "globalThis.fetch = async (url, options = {}) => {",
    "  const u = String(url);",
    "  if (options.headers.Authorization !== 'Bearer dummy') return new Response('{}', { status: 401 });",
    "  if (u.includes('/runs?')) { globalThis.__start = u; globalThis.__body = options.body; return Response.json({ data: { id: 'run123', status: 'RUNNING', defaultDatasetId: 'ds123' } }); }",
    "  if (u.includes('/actor-runs/')) return Response.json({ data: { id: 'run123', status: 'SUCCEEDED', defaultDatasetId: 'ds123' } });",
    "  if (u.includes('/datasets/')) return Response.json(rows);",
    "  return new Response('{}', { status: 404 });",
    "};",
  ].join('\n'));
  const outFile = path.join(dir, 'gh_output');
  const r = await run({ APIFY_TOKEN: 'dummy', INPUT_URLS: 'https://arxiv.org/pdf/1706.03762\nhttps://example.com/missing.pdf', INPUT_OUTPUT_DIR: 'out', GITHUB_WORKSPACE: dir, GITHUB_OUTPUT: outFile, INPUT_MAX_CHARGE_USD: '0.5' }, preload);
  assert.equal(r.code, 0, r.out);
  const files = await readdir(path.join(dir, 'out'));
  assert.ok(files.includes('results.json'));
  const md = files.find((f) => f.endsWith('.md'));
  assert.ok(md, files.join(','));
  assert.match(await readFile(path.join(dir, 'out', md), 'utf8'), /# Attention/);
  const results = JSON.parse(await readFile(path.join(dir, 'out', 'results.json'), 'utf8'));
  assert.equal(results.length, 2);
  assert.equal(results[0].converted, true);
  assert.equal(results[1].converted, false);
  const outputs = await readFile(outFile, 'utf8');
  assert.match(outputs, /converted-count=1/);
  assert.match(outputs, /failed-count=1/);
  assert.doesNotMatch(r.out, /dummy/);
});
