import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
if (process.env.NODE_ENV==='production'||process.env.VERCEL||process.env.AUTH_PUBLIC_ORIGIN)
  throw Error('仅用于本机演示。')
if(Number(process.versions.node.split('.')[0])<24) throw Error('请安装 Node.js 24。')
console.log('按锁文件检查并安装前端依赖…')
const install=spawnSync('pnpm',['install','--frozen-lockfile','--prefer-offline'],{
  shell:process.platform==='win32',stdio:'inherit'
})
if(install.status!==0){
  console.error('依赖未安装完成。请检查 pnpm 11.25.0 与网络，然后重试。')
  process.exit(1)
}
await import('./scripts/demo.mjs')
