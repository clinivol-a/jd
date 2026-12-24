import {imagingPython} from '../server/imaging/python.mjs'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {existsSync} from 'node:fs'
import {imagingReady} from '../server/imaging/health.mjs'

if (process.env.NODE_ENV==='production'||process.env.VERCEL||process.env.AUTH_PUBLIC_ORIGIN)
  throw Error('演示服务仅限本机使用。')
process.chdir(fileURLToPath(new URL('../',import.meta.url)))
if (process.platform === 'win32') process.env.PYTHONIOENCODING = 'utf-8'
if (!existsSync('node_modules/vite/bin/vite.js')) {
  console.error('请先执行 pnpm install --frozen-lockfile')
  process.exit(1)
}
const resetPassword=process.argv.includes('--reset-demo-password')
const providedPassword=process.env.CV_LOCAL_DEMO_PASSWORD
delete process.env.CV_LOCAL_DEMO_PASSWORD
if(resetPassword||providedPassword){
  const {setupDemoPassword}=await import('./demo-password.mjs')
  if(resetPassword&&!providedPassword&&process.stdin.isTTY){
    console.log('【等待键盘输入】请输入演示密码并按回车。输入不会显示，直接按回车跳过并保留原设置。')
  }
  await setupDemoPassword('.local/auth',providedPassword,resetPassword)
}
if(!existsSync('.local/auth/.env.demo-password')){
  console.log('本机未设置演示密码，启动会自动继续。请先选「手机号验证码登录」，按「演示数据」中的测试账号输入手机号，获取并复制测试验证码。')
  console.log('如需设置演示密码，请在下次启动时运行 node start.mjs --reset-demo-password')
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
console.log('正在使用合成 CT 自检上传、合并、解析与预览…')
try{
  const {checkStorage}=await import('./storage-check.mjs')
  const count=await checkStorage()
  console.log('影像自检通过：已归档并读取 '+count+' 层合成 CT。')
}catch(error){
  console.error('影像自检失败。',error.code||'',error.syscall||'',error.message)
  console.error('请检查工程路径、文件写权限及剩余磁盘空间。Windows 建议解压到简短的本地可写目录。')
  process.exit(1)
}
const feaPython=process.env.CV_FEA_PYTHON || fileURLToPath(new URL(
  '../.local/fea-python/'+(process.platform==='win32'?'Scripts/python.exe':'bin/python3'),import.meta.url))
function feaReady(){
  return spawnSync(feaPython,['-c','import gmsh, skfem, scipy, reportlab, PIL'],{
    windowsHide:true, timeout:30000
  }).status===0
}
if(!process.argv.includes('--core')){
  console.log('正在检查有限元求解和报告依赖…')
  if(!feaReady()){
    if(process.env.CV_FEA_PYTHON){
      console.error('CV_FEA_PYTHON 无法加载有限元依赖，请修正路径或取消该变量。')
      process.exit(1)
    }
    const setup=spawnSync(process.execPath,['scripts/setup-fea.mjs'],{stdio:'inherit'})
    if(setup.status!==0 || !feaReady()){
      console.error('有限元环境未就绪。请检查 Python 3.12 和安装日志。只测试重建及 CAD 可运行 node start.mjs --core。')
      process.exit(1)
    }
  }
  console.log('有限元环境检查通过。')
}else console.warn('已跳过有限元检查，仅用于影像和 CAD 联调。')
process.env.CV_IMAGING_PYTHON=imagingPython()
process.env.CV_HANDOFF_DEMO='1'
process.env.CV_DEV_PORT ||= '5278'
process.env.CV_AUTH_PORT ||= '5279'
await import('../server/admin/dev.mjs')
