// The local prototype runs bounded, isolated processes. Neither paths nor commands
// are supplied by the client. Only verified outputs leave the private run directory.
import { analysisLimits } from './limits.mjs'
import { spawn, execFile } from 'node:child_process'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { writeFile, readFile, stat } from 'node:fs/promises'
import { createInterface } from 'node:readline'
import { createArtifactManager } from '../../scripts/local-artifacts.mjs'

const script = fileURLToPath(new URL('worker.py', import.meta.url))
const python = fileURLToPath(
  new URL(
    process.platform === 'win32' ? '../../.local/fea-python/Scripts/python.exe' : '../../.local/fea-python/bin/python3',
    import.meta.url,
  ),
)
const running = new Map()
const error = (message) => Object.assign(Error(message), { status: 422 })
const tooLarge = '计算文件过大，请增大网格尺寸或选择更简单的模型。'
const unavailable = '未能启动计算服务，请检查有限元 Python 环境。'
const interrupted = '计算服务已中断，请重试。'

export const busy = () => running.size >= 2
export function currentJob(job) {
  if (!['preparing', 'running'].includes(job?.status)) return job
  return running.get(job.id)?.job || { ...job, status: 'failed', error: interrupted, logs: [...job.logs, interrupted] }
}
export function stop(jobId) {
  const run = running.get(jobId)
  if (!run) return
  run.job.status = 'cancelled'
  run.child?.kill('SIGKILL')
}
async function readOutput(path, limit) {
  if ((await stat(path)).size > limit) throw error(tooLarge)
  return readFile(path)
}

async function execute({ directory }, run, input) {
  const limits = analysisLimits(input.meta?.local === true)
  const source = join(directory, 'input.json'),
    dest = join(directory, 'output.json'),
    pdf = join(directory, 'report.pdf')
  const payload = Buffer.from(JSON.stringify(input))
  if (payload.length > limits.inputBytes) throw error(tooLarge)
  await writeFile(source, payload, { mode: 0o600, flag: 'wx' })
  const job = run.job
  if (job.status === 'cancelled') return
  const child = (run.child = spawn(process.env.CV_FEA_PYTHON || python, [script, source, dest, pdf], {
    cwd: directory,
    stdio: ['ignore', 'pipe', 'ignore'],
    windowsHide: true,
    env: {
      ...process.env,
      PYTHONIOENCODING: 'utf-8',
      PYTHONDONTWRITEBYTECODE: '1',
      TMPDIR: directory,
      TMP: directory,
      TEMP: directory,
    },
  }))
  let aborted
  const abort = (message) => {
    if (child.exitCode !== null || child.signalCode !== null || child.killed) return
    aborted = message
    child.kill('SIGKILL')
  }
  const guard = setTimeout(
    () => abort(`计算超过 ${limits.timeoutMs / 1000} 秒，请增大网格尺寸后重试。`),
    limits.timeoutMs,
  )
  // Secondary RSS guard in addition to worker geometry and sparse system limits.
  const memoryGuard =
    ['darwin', 'linux'].includes(process.platform) &&
    child.pid &&
    setInterval(() => {
      execFile('/bin/ps', ['-o', 'rss=', '-p', String(child.pid)], { timeout: 800 }, (err, output) => {
        if (!err && Number(output) > limits.memoryMiB * 1024)
          abort(`计算内存超过 ${limits.memoryMiB / 1024} GiB，请增大网格尺寸后重试。`)
      })
    }, 1000)
  const lines = createInterface({ input: child.stdout })
  lines.on('line', (line) => {
    if (line.trim() && job.logs.length < 100) job.logs.push(line.slice(0, 400))
  })
  let code
  try {
    code = await new Promise((resolve, reject) => {
      child.once('spawn', () => {
        if (job.status !== 'cancelled') job.status = 'running'
      })
      child.once('error', () => reject(error(unavailable)))
      child.once('close', resolve)
    })
  } finally {
    clearTimeout(guard)
    clearInterval(memoryGuard)
    lines.close()
  }
  if (job.status === 'cancelled') return
  if (aborted) throw error(aborted)
  const out = JSON.parse((await readOutput(dest, limits.outputBytes)).toString('utf8'))
  if (code !== 0 || out.error) throw error(out.error || interrupted)
  if (input.action === 'report') {
    out.pdf = await readOutput(pdf, limits.outputBytes)
    if (out.pdf.subarray(0, 5).toString() !== '%PDF-' || !out.pdf.subarray(-64).includes('%%EOF'))
      throw error('报告文件不完整，请重新生成。')
  }
  return out
}

// Register synchronously before responding to the HTTP request. Keep the registry
// until the terminal job state has been persisted or an interrupted run detected.
export async function compute(job, input, complete) {
  const run = { job }
  running.set(job.id, run)
  try {
    const out = await createArtifactManager().withRun(
      'fea-compute',
      (dir) => execute(dir, run, input),
      input.meta?.local === true
        ? {
            allowLargeFixture: true,
            maxBytes: analysisLimits(true).inputBytes + analysisLimits(true).outputBytes + 20 * 1024 ** 2,
          }
        : undefined,
    )
    if (job.status !== 'cancelled') complete({ ...job, status: 'completed' }, out)
  } catch (e) {
    if (job.status === 'cancelled') return
    const message = e.status ? e.message : interrupted
    complete({
      ...job,
      status: 'failed',
      error: message,
      logs: job.logs.at(-1) === message ? job.logs : [...job.logs, message],
    })
  } finally {
    running.delete(job.id)
  }
}
