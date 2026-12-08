import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,readdirSync,existsSync,rmSync,symlinkSync,realpathSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createArtifactManager,DEFAULT_RUN_BYTES} from '../scripts/local-artifacts.mjs';

function fixture(t){const root=realpathSync(mkdtempSync(join(tmpdir(),'clinivol-artifact-test-')));t.after(()=>rmSync(root,{recursive:true,force:true}));return {root,m:createArtifactManager({projectRoot:root})}}
test('successful owned temporary runs are removed automatically',async t=>{
 const {m}=fixture(t);let directory;
 assert.equal(await m.withRun('success',async run=>{directory=run.directory;writeFileSync(join(directory,'sample.txt'),'small fixture');return 42}),42);
 assert(!existsSync(directory));
});
test('failed runs preserve only requested evidence and remove bulky test inputs',async t=>{
 const {m}=fixture(t);let directory;
 await assert.rejects(m.withRun('failed',async run=>{directory=run.directory;writeFileSync(join(directory,'failure.txt'),'the actual failure');writeFileSync(join(directory,'input.bin'),Buffer.alloc(4096));run.keep('failure.txt');throw Error('expected failure')}),/expected failure/);
 assert(!existsSync(directory));const task=join(m.evidence,'failed'),saved=join(task,readdirSync(task)[0]);assert.equal(readFileSync(join(saved,'failure.txt'),'utf8'),'the actual failure');assert(!existsSync(join(saved,'input.bin')));
});
test('oversized copies are rejected before creating a destination',t=>{
 const {m,root}=fixture(t),input=join(root,'large.bin');writeFileSync(input,Buffer.alloc(8192));const run=m.createRun('budget',{maxBytes:2048});
 assert.throws(()=>run.copyFrom(input,'input.bin'),/budget/);assert(!existsSync(join(run.directory,'input.bin')));run.finish();
 assert.throws(()=>m.createRun('unbudgeted',{maxBytes:DEFAULT_RUN_BYTES+1}),/explicit size budget/);
});
test('neither live runtime nor its ancestors can be recursively copied',t=>{
 const {m,root}=fixture(t);mkdirSync(m.main,{recursive:true});writeFileSync(join(m.main,'accounts.json'),'must stay intact');const run=m.createRun('protected');
 assert.throws(()=>run.copyFrom(m.main,'clone'),/forbidden/);assert.throws(()=>run.copyFrom(join(root,'.local'),'clone'),/forbidden/);assert.throws(()=>m.acquireRuntimeLease(m.main),/protected/);run.finish();assert.equal(readFileSync(join(m.main,'accounts.json'),'utf8'),'must stay intact');
});
test('path escapes and symlink inputs cannot affect files outside an owned run',t=>{
 const {m,root}=fixture(t),input=join(root,'file.txt');writeFileSync(input,'keep');const run=m.createRun('escape');
 assert.throws(()=>run.copyFrom(input,'../escaped.txt'),/outside/);const source=join(root,'source');mkdirSync(source);symlinkSync(input,join(source,'link.txt'));
 assert.throws(()=>run.copyFrom(source,'copied'),/Symlink/);run.finish();assert.equal(readFileSync(input,'utf8'),'keep');
});
test('cleanup is a dry run by default and requires apply for expired owned artifacts',t=>{
 const {m}=fixture(t),run=m.createRun('orphan'),marker=join(run.directory,'.cv-artifacts.json'),data=JSON.parse(readFileSync(marker));data.pid=2147483647;data.createdAt='2000-01-01T00:00:00Z';writeFileSync(marker,JSON.stringify(data));
 const preview=m.cleanup();assert.equal(preview.dryRun,true);assert(preview.rows[0].eligible);assert(existsSync(run.directory));assert.equal(m.cleanup({apply:true}).deleted.length,1);assert(!existsSync(run.directory));
});
test('active runs and unmarked historical directories remain protected',t=>{
 const {m}=fixture(t),run=m.createRun('active'),old=join(m.runs,'historical');mkdirSync(old);writeFileSync(join(old,'important.txt'),'older work');
 assert.deepEqual(m.cleanup({apply:true,olderThanDays:0}).deleted,[]);assert(existsSync(run.directory));assert.equal(readFileSync(join(old,'important.txt'),'utf8'),'older work');run.finish();
});
test('foreign markers and symlink run directories are never deleted',t=>{
 const {m,root}=fixture(t),run=m.createRun('foreign'),marker=join(run.directory,'.cv-artifacts.json'),data=JSON.parse(readFileSync(marker));data.projectRoot=join(root,'somewhere-else');writeFileSync(marker,JSON.stringify(data));const outside=join(root,'outside');mkdirSync(outside);writeFileSync(join(outside,'keep.txt'),'keep');symlinkSync(outside,join(m.runs,'linked'));
 assert.deepEqual(m.cleanup({apply:true,olderThanDays:0}).deleted,[]);assert(existsSync(run.directory));assert(existsSync(join(outside,'keep.txt')));
});
test('shared QA leases prevent concurrent writers and release cleanly',t=>{
 const {m,root}=fixture(t),qa=join(root,'.local/media-review-20261207/runtime-test');mkdirSync(qa,{recursive:true});writeFileSync(join(qa,'../current-clone.json'),JSON.stringify({directory:qa}));const lease=m.acquireRuntimeLease();
 assert.equal(lease.directory,qa);assert.throws(()=>m.acquireRuntimeLease(),/already in use/);lease.release();m.acquireRuntimeLease().release();assert(existsSync(qa));
});
test('minimal managed runtimes work without cloning or a shared-runtime pointer',t=>{
 const {m}=fixture(t),run=m.createRun('minimal'),dir=join(run.directory,'runtime');mkdirSync(dir);const lease=m.acquireRuntimeLease(dir);assert.equal(lease.directory,dir);lease.release();run.finish();
});
test('a misconfigured shared pointer cannot turn protected account data into QA',t=>{
 const {m,root}=fixture(t),auth=join(root,'.local/auth'),config=join(root,'.local/media-review-20261207');mkdirSync(auth,{recursive:true});mkdirSync(config,{recursive:true});writeFileSync(join(config,'current-clone.json'),JSON.stringify({directory:auth}));
 assert.throws(()=>m.acquireRuntimeLease(),/protected data/);assert.throws(()=>m.acquireRuntimeLease(auth),/protected/);
});
