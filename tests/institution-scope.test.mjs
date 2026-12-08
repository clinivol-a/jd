import test from 'node:test';import assert from 'node:assert/strict';import{readFileSync}from'node:fs';import{execFileSync}from'node:child_process';
// Dec 4 final review explicitly permits cross-role and professional fixes; shared brand primitives remain frozen.
test('final review preserves existing brand primitives and untouched base components',()=>{for(const file of ['src/design-system/tokens.css', 'design-system/tokens.json', 'src/PageBack.tsx'])assert.deepEqual(readFileSync(file),execFileSync('git',['show',`5b3c9b959ec501100330a4c24d9794478c5ad3e3:${file}`]),file)});
