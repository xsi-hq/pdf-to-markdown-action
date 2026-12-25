import { appendFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const ACTOR = 'xsi~pdf-to-markdown';
const token = process.env.APIFY_TOKEN ?? '';

function safe(value) {
  return String(value ?? '').replaceAll(token || '\0', '[REDACTED]').replace(/[\r\n]+/g, ' ');
}

function fail(message) {
  console.log('::error::' + safe(message));
  process.exit(1);
}

function parseNumber(value, name, min, max, integer = false) {
  const number = Number(value);
  if (!String(value).trim() || !Number.isFinite(number) || number < min || number > max || (integer && !Number.isInteger(number))) {
    fail(name + ' must be ' + (integer ? 'an integer' : 'a number') + ' from ' + min + ' to ' + max);
  }
  return number;
}

function parseUrls() {
  const lines = (process.env.INPUT_URLS || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) fail('urls must contain at least one PDF link');
  if (lines.length > 100) fail('urls accepts at most 100 links per run');
  const seen = new Set();
  for (const line of lines) {
    let url;
    try { url = new URL(line); } catch { fail('not a valid URL: ' + line); }
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) fail('links must be public HTTP(S) URLs without credentials: ' + line);
    if (seen.has(line)) fail('duplicate link: ' + line);
    seen.add(line);
  }
  return lines;
}

function buildInput(urls) {
  const input = { urls };
  const pages = (process.env.INPUT_PAGES || '').trim();
  if (pages) {
    if (!/^[0-9,\-\s]+$/.test(pages)) fail('pages must look like "1-5, 8"');
    input.pages = pages;
  }
  const ocr = (process.env.INPUT_OCR || 'auto').trim();
  if (!['auto', 'off', 'always'].includes(ocr)) fail('ocr must be auto, off or always');
  input.ocr = ocr;
  input.maxPagesPerPdf = parseNumber(process.env.INPUT_MAX_PAGES_PER_PDF || '500', 'max-pages-per-pdf', 1, 5000, true);
  return input;
}

async function api(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { Authorization: 'Bearer ' + token, Accept: 'application/json', ...(options.body ? { 'Content-Type': 'application/json' } : {}) },
    signal: AbortSignal.timeout(60000),
  });
  const text = await response.text();
  if (!response.ok) {
    let detail = '';
    try { detail = JSON.parse(text)?.error?.message || ''; } catch {}
    fail('Apify API returned HTTP ' + response.status + (detail ? ': ' + detail : ''));
  }
  try { return JSON.parse(text); } catch { fail('Apify API returned invalid JSON'); }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const TERMINAL = ['SUCCEEDED', 'FAILED', 'ABORTED', 'TIMED-OUT'];

async function runActor(input, maxCharge, timeoutSecs) {
  const base = 'https://api.apify.com/v2';
  const started = await api(base + '/acts/' + ACTOR + '/runs?maxTotalChargeUsd=' + encodeURIComponent(maxCharge) + '&timeout=' + timeoutSecs, {
    method: 'POST',
    body: JSON.stringify(input),
  });
  let run = started?.data;
  if (!run?.id) fail('Apify did not return a run ID');
  console.log('Actor run started: https://console.apify.com/actors/runs/' + run.id);
  const deadline = Date.now() + (timeoutSecs + 120) * 1000;
  while (!TERMINAL.includes(run.status)) {
    if (Date.now() > deadline) fail('Actor run did not finish within ' + (timeoutSecs + 120) + ' seconds');
    await sleep(5000);
    run = (await api(base + '/actor-runs/' + run.id))?.data;
    if (!run || typeof run.status !== 'string') fail('Apify returned an invalid run status');
  }
  if (run.status !== 'SUCCEEDED') fail('Actor run ended with status ' + run.status);
  const rows = await api(base + '/datasets/' + run.defaultDatasetId + '/items?format=json&clean=true&limit=1000');
  if (!Array.isArray(rows)) fail('Apify dataset response was not an array');
  return { run, rows };
}

function slug(value, index) {
  const s = String(value || '').toLowerCase().replace(/\.pdf$/i, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  return String(index + 1).padStart(2, '0') + '-' + (s || 'document');
}

function cell(value) {
  return safe(value ?? '').replaceAll('|', '&#124;') || '-';
}

async function main() {
  if (!token.trim()) fail('apify-token is required');
  const urls = parseUrls();
  const input = buildInput(urls);
  const maxCharge = parseNumber(process.env.INPUT_MAX_CHARGE_USD || '1', 'max-charge-usd', 0.01, 1000);
  const timeoutSecs = parseNumber(process.env.INPUT_TIMEOUT_SECONDS || '600', 'timeout-seconds', 30, 3600, true);
  const outDir = path.resolve(process.env.GITHUB_WORKSPACE || process.cwd(), (process.env.INPUT_OUTPUT_DIR || 'pdf-markdown').trim() || 'pdf-markdown');

  const { run, rows } = await runActor(input, maxCharge, timeoutSecs);
  await mkdir(outDir, { recursive: true });

  const results = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i] || {};
    const markdown = typeof row.markdown === 'string' ? row.markdown : '';
    const ok = !row.error && markdown.trim().length > 0;
    let file = null;
    if (ok) {
      let name = row.fileName;
      if (!name) { try { name = path.basename(new URL(row.url || row.input || '').pathname); } catch { name = ''; } }
      file = slug(name || row.title, i) + '.md';
      await writeFile(path.join(outDir, file), markdown.endsWith('\n') ? markdown : markdown + '\n');
    }
    results.push({
      url: safe(row.url || row.input || ''),
      converted: ok,
      file,
      title: row.title ? safe(row.title) : null,
      pageCount: Number.isFinite(row.pageCount) ? row.pageCount : null,
      pagesConverted: Number.isFinite(row.pagesConverted) ? row.pagesConverted : null,
      wordCount: Number.isFinite(row.wordCount) ? row.wordCount : null,
      charged: typeof row.charged === 'boolean' ? row.charged : null,
      error: ok ? null : safe(row.error || row.errorType || 'no Markdown returned'),
    });
  }

  const resultsPath = path.join(outDir, 'results.json');
  await writeFile(resultsPath, JSON.stringify(results, null, 2) + '\n');
  const converted = results.filter((r) => r.converted).length;
  const failed = results.length - converted;

  const summary = [
    '## PDF to Markdown',
    '',
    'Converted ' + converted + ' of ' + results.length + ' PDF link(s) with [xsi/pdf-to-markdown](https://apify.com/xsi/pdf-to-markdown) on Apify.',
    '',
    '| # | Link | Markdown file | Pages | Words | Note |',
    '|---|---|---|---|---|---|',
    ...results.map((r, i) => '| ' + (i + 1) + ' | ' + cell(r.url) + ' | ' + cell(r.file) + ' | ' + cell(r.pagesConverted ?? r.pageCount) + ' | ' + cell(r.wordCount) + ' | ' + cell(r.error) + ' |'),
    '',
  ].join('\n');
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, summary);
  console.log(summary);

  if (process.env.GITHUB_OUTPUT) {
    await appendFile(process.env.GITHUB_OUTPUT, [
      'converted-count=' + converted,
      'failed-count=' + failed,
      'results-json=' + resultsPath,
      'output-dir=' + outDir,
      '',
    ].join('\n'));
  }
  if (converted === 0) fail('No PDF was converted to Markdown. See results.json for the reason of each link.');
}

main().catch((error) => fail(error?.message || String(error)));
