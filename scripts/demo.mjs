import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {existsSync} from 'node:fs'
import {imagingReady} from '../server/imaging/health.mjs'

if (process.env.NODE_ENV==='production'||process.env.VERCEL||process.env.AUTH_PUBLIC_ORIGIN)
  throw Error('演示服务仅限本机使用。')
process.chdir(fileURLToPath(new URL('../',import.meta.url)))
if (!existsSync('node_modules/vite/bin/vite.js')) {
  console.error('请先执行 pnpm install --frozen-lockfile')
  process.exit(1)
}
console.log('正在检查 DICOM 解析和三维重建环境…')
if (!await imagingReady()) {
  if (process.env.CV_IMAGING_PYTHON) {
    console.error('CV_IMAGING_PYTHON 指定的解释器无法加载影像依赖，请检查路径与依赖，或取消该变量后重新启动。')
    process.exit(1)
  }
  console.log('正在安装本机影像依赖，首次运行需要联网。')
  const setup=spawnSync(process.execPath,['scripts/setup-imaging.mjs'],{stdio:'inherit'})
  if (setup.status!==0 || !await imagingReady()) {
    console.error('影像服务未就绪。请检查 Python 3.12、网络和上方安装信息，再运行 pnpm demo。')
    process.exit(1)
  }
}
console.log('影像环境检查通过。')
process.env.CV_HANDOFF_DEMO='1'
process.env.CV_DEV_PORT ||= '5278'
process.env.CV_AUTH_PORT ||= '5279'
await import('../server/admin/dev.mjs')
