import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gitRepo } from './git-fixture.mjs';
import { handoff, context, finish } from '../../scripts/tooling/handoff.mjs';

const save = { agent:'codex', rev:'0', task:'85', checks:'pending', next:'test', files:['README.md'] };

test('handoff isolates branches and rejects stale writers and drift', t => {
  const { dir, run, put } = gitRepo(t);
  const call = (action, args) => handoff(dir, action, args);
  call('save', save);
  assert.throws(() => call('save', save), /Revision/);
  assert.throws(() => call('save', {...save, agent:'claude', rev:'1'}), /Resume/);
  put('README.md','different');
  assert.deepEqual(call('digest').changed,['README.md']);
  const resume = {agent:'claude',rev:'1'};
  assert.throws(() => call('resume',resume), /Cannot resume/);
  call('save',{...save,rev:'1'});
  assert.equal(call('resume',{...resume,rev:'2'}).status,'working');
  assert.throws(() => call('save',{...save,rev:'3'}), /Another agent/);
  assert.equal(call('events').length,3);
  run('switch','-q','-c','other');
  assert.equal(call('digest').rev,0);
  for (const file of ['../x','.git/config','.env','a.keytab','a.db','C:/foo','a:stream']) {
    assert.throws(() => call('save',{...save,files:[file]}), /Unsafe/);
  }
});

test('only matching Stop refreshes the declared files once', t => {
  const { dir, put } = gitRepo(t);
  const session = context(dir,'one').match(/--session (\w+)/)[1];
  handoff(dir,'save',{...save,session,status:'working'});
  put('README.md','edit');
  finish(dir,'two','codex');
  finish(dir,'one','gemini');
  assert.equal(handoff(dir,'digest').rev,1);
  finish(dir,'one','codex');
  finish(dir,'one','codex');
  const state = handoff(dir,'digest');
  assert.equal(state.rev,2);
  assert.equal(state.status,'ready');
  assert.match(state.checks,/Recheck/);
  assert.deepEqual(state.changed,[]);
});
