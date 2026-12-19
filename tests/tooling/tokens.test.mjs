import assert from 'node:assert/strict';
import test from 'node:test';
import { TOKENS, roll, expiry } from '../../scripts/tooling/tokens.mjs';
import { verdict } from '../../scripts/tooling/pre-tool-guard.mjs';

function fakeCloudflare(tokens) {
  const calls = [];
  const created = [];
  const fetchImpl = async (url, { method, body }) => {
    const path = url.replace('https://api.cloudflare.com/client/v4', '');
    calls.push(`${method} ${path}`);
    let result;
    if (path === '/user/tokens' && method === 'GET') result = tokens;
    else if (path === '/user/tokens' && method === 'POST') { created.push(JSON.parse(body)); result = { id: 'new', value: 'SECRET' }; }
    else if (path === '/user/tokens/permission_groups') result = [
      { id: 'g-d1', name: 'D1 Write', scopes: ['com.cloudflare.api.account'] },
      { id: 'g-access-zone', name: 'Access: Apps and Policies Write', scopes: ['com.cloudflare.api.account.zone'] },
      { id: 'g-access-account', name: 'Access: Apps and Policies Write', scopes: ['com.cloudflare.api.account'] },
      { id: 'g-revoke', name: 'Access: Organizations Revoke', scopes: ['com.cloudflare.api.account'] },
    ];
    else if (path === '/user/tokens/seed') result = { policies: [{ effect: 'allow', resources: { a: '*' }, permission_groups: [{ id: 'g1', name: 'x' }] }] };
    else if (method === 'DELETE') result = {};
    return { status: 200, json: async () => ({ success: true, result }) };
  };
  return { calls, created, fetchImpl };
}

test('roll creates a scoped token, pipes it to the Worker on stdin, then deletes the old one', async () => {
  const cf = fakeCloudflare([{ id: 'old', name: 'tt-d1-export' }, { id: 'other', name: 'keep-me' }]);
  const runs = [];
  const out = await roll('d1-export', { token: 'ADMIN', accountId: 'acc', fetchImpl: cf.fetchImpl, now: 0, runImpl: async (c, a, input) => runs.push([c, a.join(' '), input]) });
  assert.equal(out.expiresOn, expiry(365, 0));
  assert.deepEqual(runs, [['pnpm', 'demo:wrangler secret put D1_EXPORT_TOKEN --config wrangler.toml', 'SECRET']]);
  assert.deepEqual(cf.calls, ['GET /user/tokens', 'GET /user/tokens/permission_groups', 'POST /user/tokens', 'DELETE /user/tokens/old']);
});

test('a failed push deletes the new token and keeps the old one', async () => {
  const cf = fakeCloudflare([{ id: 'old', name: 'tt-d1-export' }]);
  await assert.rejects(roll('d1-export', { token: 'ADMIN', accountId: 'acc', fetchImpl: cf.fetchImpl, runImpl: async () => { throw new Error('wrangler failed'); } }), /wrangler failed/);
  assert.deepEqual(cf.calls.slice(-1), ['DELETE /user/tokens/new']);
});

// Private repo on GitHub Free ignores environment secrets (scripts/tooling/pc-ci/README.md): ci-deploy sets both copies.
test('ci-deploy copies the seed token permissions, sets the repo and env secrets and never deletes the seed', async () => {
  const cf = fakeCloudflare([{ id: 'seed', name: 'Edit Cloudflare Workers' }]);
  const runs = [];
  await roll('ci-deploy', { token: 'ADMIN', accountId: 'acc', fetchImpl: cf.fetchImpl, runImpl: async (c, a, input) => runs.push([c, a.join(' '), input]) });
  assert.deepEqual(runs.map((r) => r.slice(0, 2)), [
    ['gh', 'secret set CLOUDFLARE_API_TOKEN --repo advertruongthinh-code/TruongThinhWebsite'],
    ['gh', 'secret set CLOUDFLARE_API_TOKEN --repo advertruongthinh-code/TruongThinhWebsite --env cloudflare-deploy'],
    ['gh', 'variable delete CLOUDFLARE_API_TOKEN --repo advertruongthinh-code/TruongThinhWebsite --env cloudflare-deploy'],
  ]);
  assert.equal(runs[0][2], 'SECRET');
  assert.equal(runs[1][2], 'SECRET');
  assert.ok(!cf.calls.some((c) => c.startsWith('DELETE')));
});

test('the guard blocks reading the bootstrap token file', () => {
  assert.match(verdict({ tool_input: { file_path: 'C:/Users/x/.truongthinh/cf-token-admin' } }), /Blocked/);
  assert.match(verdict({ tool_input: { command: 'cat ~/.truongthinh/cf-token-admin' } }), /Blocked/);
});

test('cms-access asks for the account-scoped Access group (not the zone group with the same name) and the session revoke group', async () => {
  const cf = fakeCloudflare([]);
  await roll('cms-access', { token: 'ADMIN', accountId: 'acc', fetchImpl: cf.fetchImpl, runImpl: async () => {} });
  assert.deepEqual(cf.created[0].policies[0].permission_groups, [{ id: 'g-access-account' }, { id: 'g-revoke' }]);
});

// Cards moved into the site repository (owner 2026-12-12): the workflows write them with their own token.
test('the ops tokens are gone, and a pasted GitHub token still reaches its target', async () => {
  assert.deepEqual(Object.keys(TOKENS).filter((key) => key.startsWith('ops-')), []);
  assert.ok(!JSON.stringify(TOKENS).includes('OPS_TOKEN'), 'no entry fills an OPS_TOKEN secret');
  const calls = [];
  const runImpl = async (cmd, args, input) => calls.push([cmd, ...args, input]);
  const answers = ['tok-d', '2027-11-30'];
  const promptImpl = async () => answers.shift();
  assert.deepEqual(await roll('cms-dispatch', { runImpl, promptImpl }), { key: 'cms-dispatch', expiresOn: '2027-11-30' });
  assert.deepEqual(calls.map((c) => c[4]), ['GITHUB_ACTIONS_TOKEN']);
});

test('PC tokens are pasted by the owner and stored on this PC only, through store-token.ps1 on stdin', async () => {
  const calls = [];
  const runImpl = async (cmd, args, input) => calls.push([cmd, ...args, input]);
  const answers = ['tok-runner', '2027-12-08', 'tok-gate', '2027-12-08'];
  const promptImpl = async () => answers.shift();
  await roll('tt-pc-runner', { runImpl, promptImpl });
  await roll('tt-pc-gate', { runImpl, promptImpl });
  assert.equal(calls.length, 2, 'no GitHub secret, no Worker secret');
  assert.deepEqual(calls[0].slice(0, 2), ['pwsh', '-NoProfile']);
  assert.ok(calls[0].join(' ').includes('scripts/tooling/pc-ci/store-token.ps1 -Name tt-pc-runner'));
  assert.equal(calls[0].at(-1), 'tok-runner');
  assert.equal(calls[1].at(-1), 'tok-gate');
});
