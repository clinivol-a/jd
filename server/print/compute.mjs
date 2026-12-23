// No user-supplied executable, output path, profile or raw commands.
import {spawn,execFile} from 'node:child_process'
import {existsSync} from 'node:fs'
import {writeFile,readFile,stat} from 'node:fs/promises'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createArtifactManager} from '../../scripts/local-artifacts.mjs'

const win = process.platform==='win32'
const local = fileURLToPath(new URL('../../.local/',import.meta.url))
const python = join(local,'print-python',win?'Scripts/python.exe':'bin/python3')
const worker = fileURLToPath(new URL('./worker.py',import.meta.url))
const app = 'PrusaSlicer.app/Contents/MacOS/PrusaSlicer'
const localCLI = join(local,'print-tools',app)
const workingCLI = process.platform === 'darwin'
  ? (existsSync(localCLI)?localCLI:join('/Applications',app)) : 'prusa-slicer'
const missing = '打印计算服务未就绪，请执行 pnpm print:setup 并检查 PrusaSlicer 路径。'
const interrupted = '打印计算中断，请检查内存与运行环境后重试。'
const tooLarge = '本地切片超出资源上限，请减少打印件数或增大层厚。'
const fail = (msg,status=422) => Object.assign(new Error(msg), {status})
const MiB = 1024**2
let running = 0

async function load(path,maxMB){
  if ((await stat(path)).size > maxMB*MiB) throw fail(tooLarge)
  return readFile(path)
}
async function execute({directory},payload,signal){
  const src=join(directory,'plan.json')
  await writeFile(src,payload,{mode:0o600,flag:'wx'})
  signal?.throwIfAborted()
  const child=spawn(process.env.CV_PRINT_PYTHON || python,['-B',worker],{
    detached:!win,cwd:directory,windowsHide:true,stdio:['ignore','ignore',process.env.CV_PRINT_DEBUG?'inherit':'ignore'],
    env:{...process.env,CV_PRUSA_SLICER:process.env.CV_PRUSA_SLICER || workingCLI,
      TMPDIR:directory,TEMP:directory,TMP:directory,PYTHONIOENCODING:'utf-8',OMP_NUM_THREADS:'1',OPENBLAS_NUM_THREADS:'1'}
  })
  let reason
  const stop = (error) => {
    if (child.exitCode!==null||child.signalCode!==null||!child.pid||reason) return
    reason=error
    if(win) execFile('taskkill',['/pid',String(child.pid),'/T','/F'],()=>{})
    else try {process.kill(-child.pid,'SIGKILL')} catch {child.kill('SIGKILL')}
  }
  const abort=()=>stop(fail('已取消打印计算。',409))
  const timeout=setTimeout(()=>stop(fail('切片超过 120 秒，请减小任务规模后重试。')),120000)
  const memoryGuard=!win&&child.pid&&setInterval(()=>{
    execFile('/bin/ps',['-eo','pgid=,rss='],{timeout:900},(err,output)=>{
      if(err)return
      const rss=output.trim().split('\n').reduce((sum,line)=>{
        const [pgid,mem]=line.trim().split(/\s+/).map(Number)
        return pgid===child.pid ? sum+mem : sum
      },0)
      if (rss>2*MiB) stop(fail(tooLarge))
    })
  },1000)
  signal?.addEventListener('abort',abort,{once:true})
  try {
    const code=await new Promise((resolve,reject)=>{
      child.once('error',()=>reject(fail(missing)))
      child.once('close',resolve)
    })
    if(reason) throw reason
    const result=JSON.parse(await load(join(directory,'result.json'),64))
    if(result.error||code!==0)throw fail(result.error||interrupted)
    if(result.stats){
      result.gcode=await load(join(directory,'print.gcode'),48)
      if(!result.gcode.includes(';LAYER_CHANGE')||!result.gcode.includes('G1 '))throw fail('切片文件缺少有效轨迹。')
    }
    if(result.document){
      const pdf=await load(join(directory,'report.pdf'),12)
      if(!pdf.subarray(0,5).equals(Buffer.from('%PDF-'))||!pdf.subarray(-64).includes('%%EOF'))throw fail('打印报告生成不完整。')
      return {pdf, pages:result.pages}
    }
    return result
  } finally {
    signal?.removeEventListener('abort',abort)
    clearTimeout(timeout)
    clearInterval(memoryGuard)
  }
}

export async function compute(input,signal){
  signal?.throwIfAborted()
  if (running>=2)throw fail('本地打印计算队列已满，请稍后重试。',429)
  const payload=Buffer.from(JSON.stringify(input))
  if(payload.length>64*MiB)throw fail(tooLarge)
  running++
  try {
    return await createArtifactManager().withRun('print-compute',dir=>execute(dir,payload,signal))
  } catch(e){
    if(e?.status || signal?.aborted)throw e
    if(process.env.CV_PRINT_DEBUG) console.error(e)
    throw fail(interrupted)
  } finally {running--}
}
