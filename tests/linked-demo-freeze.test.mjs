import test from 'node:test';import assert from 'node:assert/strict';import{readFileSync}from'node:fs';import{execFileSync}from'node:child_process';
// Dec 4 final review explicitly permits cross-role and professional fixes; shared brand primitives remain frozen.
test('final review preserves existing brand primitives and untouched base components',()=>{for(const file of ['src/design-system/tokens.css', 'src/cad/cadProject.ts'])assert.deepEqual(readFileSync(file),execFileSync('git',['show',`b77b92da4ad8db5ac13637b00a04f0a1385be80f:${file}`]),file)});
