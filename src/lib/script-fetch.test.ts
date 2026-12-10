import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const SRC = path.resolve(__dirname, '..');

// node-fetch 3 is ESM-only. require('node-fetch') returns the module namespace
// object, not the fetch function, so `fetch(url)` throws "fetch is not a
// function". Node 18+ ships a global fetch, which the scripts use instead.
const SCRIPTS_THAT_CALL_FETCH = [
  'metadata.js',
  'collect-jito.js',
  'consolidate.js',
  'buy-jito.js',
  'rescue-tokens.js',
  'distribute.js',
];

describe('scripts that call fetch', () => {
  it.each(SCRIPTS_THAT_CALL_FETCH)('%s does not shadow the global fetch with require("node-fetch")', (file) => {
    const source = readFileSync(path.join(SRC, file), 'utf8');
    expect(source).not.toMatch(/require\(\s*['"]node-fetch['"]\s*\)/);
  });
});

describe('metadata.js', () => {
  it('uploads the metadata form to the pump.fun IPFS endpoint and prints the URI', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'atomic-metadata-'));
    const preload = path.join(dir, 'stub-fetch.cjs');
    writeFileSync(
      preload,
      `globalThis.fetch = async (url, init) => {
        const body = init.body;
        console.error('STUB ' + JSON.stringify({
          url: String(url),
          method: init.method,
          name: body.get('name'),
          symbol: body.get('symbol'),
          fileIsBlob: body.get('file') instanceof Blob,
          fileName: body.get('file').name,
        }));
        return new Response(JSON.stringify({ metadataUri: 'https://ipfs.io/ipfs/stub-cid' }), { status: 200 });
      };`,
    );
    const result = spawnSync(process.execPath, ['--require', preload, path.join(SRC, 'metadata.js')], {
      env: { ...process.env, NAME: 'AtomicTest', SYMBOL: 'ATM' },
      encoding: 'utf8',
    });
    expect(result.stderr).not.toMatch(/fetch is not a function/);
    expect(result.status).toBe(0);
    expect(result.stdout.trim()).toBe('https://ipfs.io/ipfs/stub-cid');
    const stub = JSON.parse(/STUB (.*)/.exec(result.stderr)![1]!);
    expect(stub).toMatchObject({
      url: 'https://pump.fun/api/ipfs',
      method: 'POST',
      name: 'AtomicTest',
      symbol: 'ATM',
      fileIsBlob: true,
      fileName: 'placeholder.png',
    });
  });
});
