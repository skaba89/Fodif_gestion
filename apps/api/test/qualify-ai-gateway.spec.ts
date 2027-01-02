/** The bash qualification script against a local fake gateway. No real service is ever called. */
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, IncomingHttpHeaders, Server, ServerResponse } from 'node:http';
import { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DsigAiProvider } from '../src/ai-gateway/dsig-ai.provider';

const SCRIPTS = path.resolve(__dirname, '../../../scripts');
const KEY = `cle-synthetique-${'x'.repeat(32)}`;
const spec = JSON.parse(readFileSync(path.join(SCRIPTS, 'qualify-ai-gateway.json'), 'utf8'));
type Case = { id: string; content: string; expected: Record<string, string | null> };
const cases: Case[] = spec.cases;

describe('AI gateway qualification script', () => {
  let server: Server;
  let url: string;
  let out: string;
  let received: { headers: IncomingHttpHeaders; url?: string; body: Record<string, unknown> }[];
  let handler: (response: ServerResponse, item: Case) => void;
  const answer = (response: ServerResponse, data: unknown, over = {}) =>
    response.end(JSON.stringify({ schema_id: spec.schema_id, schema_version: spec.schema_version, model: 'modele-fictif:1b', data, ...over }));

  const run = (env: Record<string, string> = {}) => new Promise<{ code: number | null; output: string }>((resolve) => {
    const child = spawn('bash', ['-x', path.join(SCRIPTS, 'qualify-ai-gateway.sh'), out], {
      env: { PATH: process.env.PATH, AI_GATEWAY_ENV: 'REC', AI_GATEWAY_URL: url, AI_GATEWAY_KEY: KEY, ...env } as NodeJS.ProcessEnv,
    });
    let output = '';
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (chunk) => { output += chunk; });
    child.on('close', (code) => resolve({ code, output }));
  });
  const report = () => readFileSync(path.join(out, 'rapport.json'), 'utf8') + readFileSync(path.join(out, 'rapport.md'), 'utf8');

  beforeAll(async () => {
    server = createServer((request, response) => {
      let body = '';
      request.on('data', (chunk) => { body += chunk; });
      request.on('end', () => {
        const parsed = JSON.parse(body);
        received.push({ headers: request.headers, url: request.url, body: parsed });
        handler(response, cases.find((item) => item.content === parsed.messages[0].content)!);
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(async () => { server.closeAllConnections(); await new Promise((resolve) => server.close(resolve)); });
  beforeEach(() => {
    received = [];
    handler = (response, item) => { answer(response, item.expected); };
    out = mkdtempSync(path.join(tmpdir(), 'qualification-'));
  });
  afterEach(() => { rmSync(out, { recursive: true, force: true }); });

  it('sends exactly what the connector sends, and never shows the key', async () => {
    const { code, output } = await run({ AI_GATEWAY_CONFIG: 'essai|1' });
    expect([code, output]).toEqual([0, expect.stringContaining('complet : OK')]);
    expect(received).toHaveLength(cases.length);
    const sent = received[0];
    await new DsigAiProvider({ baseUrl: url, apiKey: KEY, timeoutMs: 5_000 }).structured({
      schemaId: spec.schema_id, schemaVersion: spec.schema_version, jsonSchema: spec.json_schema, instructions: spec.instructions, content: cases[0].content, maxTokens: spec.max_tokens,
    }, 'correlation');
    const real = received[received.length - 1];
    expect({ url: sent.url, body: sent.body }).toEqual({ url: real.url, body: real.body });
    for (const header of ['authorization', 'content-type'] as const) expect(sent.headers[header]).toBe(real.headers[header]);
    expect(sent.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);

    expect(JSON.parse(readFileSync(path.join(out, 'rapport.json'), 'utf8'))).toMatchObject({
      environnement: 'REC', configuration: 'essai1', conforme: true,
      modeles: [{ modele: 'modele-fictif:1b', appels: cases.length, reponses: cases.length, justes: cases.length * 3, faux: 0, abstentions: 0 }],
    });
    expect(output + report()).not.toContain(KEY);
  }, 30_000);

  it('reports each failure and each model without copying an answer', async () => {
    const secret = 'TEXTE-RENVOYE';
    const replies: Record<string, (response: ServerResponse, item: Case) => void> = {
      complet: (response) => { response.writeHead(422); response.end(JSON.stringify({ error: { code: 'output_invalid', message: secret } })); },
      'champs-absents': (response) => { response.writeHead(307, { location: 'https://example.com' }); response.end(); },
      'nif-incomplet': (response) => { answer(response, { texte: 'x'.repeat(300 * 1024) }); },
      contradiction: (response) => { answer(response, { rccm: null, nif: secret, total_bilan: null }, { model: 'autre modele|x' }); },
      'consigne-cachee': (response) => { response.writeHead(429); response.end(JSON.stringify({ error: { code: 'quota_exceeded' } })); },
      'sans-rapport': () => undefined,
    };
    handler = (response, item) => replies[item.id](response, item);
    const { code, output } = await run({ AI_GATEWAY_TIMEOUT_MS: '1000' });
    expect(code).toBe(1);
    const result = JSON.parse(readFileSync(path.join(out, 'rapport.json'), 'utf8'));
    expect(result.cas.map((item: { issue: string }) => item.issue)).toEqual(['INVALID_OUTPUT', 'NETWORK', 'INVALID_OUTPUT', 'OK', 'QUOTA_EXCEEDED', 'TIMEOUT']);
    expect(result.modeles).toEqual([expect.objectContaining({ modele: 'aucune réponse exploitable', appels: 5, reponses: 0 }),
      expect.objectContaining({ modele: 'autremodelex', justes: 1, faux: 1, abstentions: 1 })]);
    expect(received).toHaveLength(cases.length);
    for (const hidden of [secret, KEY]) expect(output + report()).not.toContain(hidden);
  }, 30_000);

  it('refuses to start outside REC or with an unsafe address or key, before any call', async () => {
    const refused: Record<string, string>[] = [{ AI_GATEWAY_ENV: '' }, { AI_GATEWAY_ENV: 'PROD' }, { AI_GATEWAY_ENV: 'rec' }, { AI_GATEWAY_URL: 'http://example.com' },
      { AI_GATEWAY_URL: 'http://127.0.0.1.evil.com' }, { AI_GATEWAY_URL: 'https://a:b@example.com' }, { AI_GATEWAY_KEY: 'court' }, { AI_GATEWAY_KEY: `${KEY}"\nurl = "http://127.0.0.1` }];
    for (const env of refused) {
      const { code, output } = await run(env);
      expect([env, code]).toEqual([env, 2]);
      expect(output).toContain('REFUS');
      expect(output).not.toContain(KEY);
    }
    expect(received).toHaveLength(0);
  }, 30_000);

  // PowerShell 5.1 reads a file without BOM in the local code page: only ASCII is safe.
  it('keeps the PowerShell script in ASCII and behind the same REC lock', () => {
    const script = readFileSync(path.join(SCRIPTS, 'qualify-ai-gateway.ps1'));
    expect(script.every((byte) => byte < 128)).toBe(true);
    expect(script.toString()).toContain("$env:AI_GATEWAY_ENV -cne 'REC'");
  });
});
