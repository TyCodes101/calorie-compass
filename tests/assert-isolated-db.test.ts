// @vitest-environment node
import { expect, it, vi } from 'vitest';
import { assertIsolatedDatabase } from '../scripts/preview/assert-isolated-db.mjs';

const baseUrl = 'https://calorie-compass-preview-123-tyler-cox-s-projects1.vercel.app';
const expectedCommit = 'a'.repeat(40);
const report = {
  environment: 'preview', deployment: { url: baseUrl }, git: { commit: expectedCommit },
  database: { source: 'preview', active: '0123456789abcdef', productionVar: 'fedcba9876543210' },
};

it('proves the deployment identity without following redirects', async () => {
  const fetcher = vi.fn(async () => Response.json(report));
  expect(await assertIsolatedDatabase({ baseUrl, expectedCommit, bypass: 'test-bypass', fetcher }))
    .toMatchObject({ ok: true, canonical: baseUrl, active: report.database.active });
  expect(fetcher).toHaveBeenCalledWith(baseUrl + '/api/version', expect.objectContaining({
    redirect: 'error', headers: { Accept: 'application/json', 'x-vercel-protection-bypass': 'test-bypass' },
  }));
});

it.each([
  ['empty', ''],
  ['other project', 'https://example.test'],
  ['same project name on another team', 'https://calorie-compass-123-other-team.vercel.app'],
  ['http', 'http://calorie-compass-preview-123-tyler-cox-s-projects1.vercel.app'],
  ['user info', 'https://demo@calorie-compass-preview-123-tyler-cox-s-projects1.vercel.app'],
  ['path', baseUrl + '/another-path'],
])('refuses %s before sending a request', async (_name, url) => {
  const fetcher = vi.fn();
  expect(await assertIsolatedDatabase({ baseUrl: url, fetcher })).toMatchObject({ ok: false });
  expect(fetcher).not.toHaveBeenCalled();
});

it.each([
  ['5xx', () => new Response('', { status: 503 })],
  ['unexpected JSON', () => new Response('<body>')],
  ['network error', () => { throw new Error('network error'); }],
  ['timeout', () => { throw new DOMException('timed out', 'TimeoutError'); }],
  ['production', () => Response.json({ ...report, environment: 'production' })],
  ['missing identity', () => Response.json({ ...report, database: undefined })],
  ['missing fingerprint', () => Response.json({ ...report, database: { source: 'preview', active: report.database.active } })],
  ['matching fingerprints', () => Response.json({ ...report, database: { ...report.database, productionVar: report.database.active } })],
  ['wrong source', () => Response.json({ ...report, database: { ...report.database, source: 'local' } })],
  ['wrong commit', () => Response.json({ ...report, git: { commit: 'b'.repeat(40) } })],
  ['wrong deployment', () => Response.json({ ...report, deployment: { url: 'https://example.test' } })],
])('refuses %s', async (_name, reply) => {
  expect(await assertIsolatedDatabase({ baseUrl, expectedCommit, fetcher: async () => reply() })).toMatchObject({ ok: false });
});

it('pins an alias to its immutable deployment and checks the second response', async () => {
  const alias = 'https://calorie-compass-git-preview-tyler-cox-s-projects1.vercel.app';
  const fetcher = vi.fn(async () => Response.json(report));
  expect(await assertIsolatedDatabase({ baseUrl: alias, expectedCommit, fetcher })).toMatchObject({ ok: true, canonical: baseUrl });
  expect(fetcher).toHaveBeenCalledTimes(2);
  const different = vi.fn()
    .mockResolvedValueOnce(Response.json(report))
    .mockResolvedValueOnce(Response.json({ ...report, database: { ...report.database, active: '1234567890abcdef' } }));
  expect(await assertIsolatedDatabase({ baseUrl: alias, expectedCommit, fetcher: different })).toMatchObject({ ok: false });
});
