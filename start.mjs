import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
if (process.env.NODE_ENV==='production'||process.env.VERCEL||process.env.AUTH_PUBLIC_ORIGIN)
  throw Error('仅用于本机演示。')
if(Number(process.versions.node.split('.')[0])<24) throw Error('请安装 Node.js 24。')
console.log('按锁文件检查并安装前端依赖…')
// pnpm may be a .cmd shim on Windows. Only pass a fixed install command.
// Never include terminal input, demo credentials or user arguments.
const env={...process.env}
delete env.CV_LOCAL_DEMO_PASSWORD
const options={stdio:'inherit',env,shell:false}
const install=process.platform==='win32'
  ? spawnSync(process.env.ComSpec||'cmd.exe',['/d','/s','/c','pnpm install --frozen-lockfile --prefer-offline'],options)
  : spawnSync('pnpm',['install','--frozen-lockfile','--prefer-offline'],options)
if(install.status!==0){
  console.error('依赖未安装完成。请检查 pnpm 11.25.0 与网络，然后重试。')
  process.exit(1)
}
await import('./scripts/demo.mjs')
