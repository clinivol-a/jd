import{build}from'esbuild';import{mkdtempSync,rmSync}from'node:fs';import{tmpdir}from'node:os';import{join}from'node:path';import{pathToFileURL}from'node:url';
// Node's type stripping does not resolve Vite's extensionless TS imports.
export async function loadTsModule(entry){const dir=mkdtempSync(join(tmpdir(),'cv-ts-test-'));try{const outfile=join(dir,'module.mjs');await build({entryPoints:[entry],bundle:true,platform:'node',format:'esm',outfile});return await import(pathToFileURL(outfile).href)}finally{rmSync(dir,{recursive:true,force:true})}}
