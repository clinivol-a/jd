// Isolated libraries and a local CLI. Never install a printer profile on the host.
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {existsSync, mkdirSync, readFileSync} from 'node:fs'
import {resolve, join} from 'node:path'
import {createArtifactManager} from './local-artifacts.mjs'

const win = process.platform === 'win32'
const venv = name => resolve('.local', name+'-python', win?'Scripts/python.exe':'bin/python3')
function run(program, ...args) {
  const done = spawnSync(program, args, {stdio: 'inherit'})
  if (done.error || done.status !== 0) throw done.error || Error(program + ' 未成功执行')
}
if (!existsSync(venv('print'))) {
  const base = process.env.CV_PRINT_BASE_PYTHON || ['fea','imaging'].map(venv).find(existsSync) || (win?'python':'python3')
  run(base,'-c','import sys; assert sys.version_info >= (3,12), "请用 CV_PRINT_BASE_PYTHON 指定 Python 3.12 或更高版本"')
  run(base,'-m','venv',resolve('.local/print-python'))
}
run(venv('print'),'-m','pip','install','--only-binary=:all:','--disable-pip-version-check','-r','server/print/requirements.txt')
run(venv('print'),'-B','-c','import numpy, reportlab, manifold3d, PIL')

const app = resolve('.local/print-tools/PrusaSlicer.app')
const bin = 'Contents/MacOS/PrusaSlicer'
const systemApp = '/Applications/PrusaSlicer.app'
let cli = process.env.CV_PRUSA_SLICER
if (!cli && process.platform === 'darwin') {
  if (existsSync(join(systemApp,bin))) cli = join(systemApp,bin)
  else {
    if (!existsSync(app)) await createArtifactManager().withRun('print-tools',async ({directory}) => {
      const dmg = join(directory,'PrusaSlicer.dmg')
      const source = 'https://github.com/prusa3d/PrusaSlicer/releases/download/version_2.9.8/PrusaSlicer-2.9.8.dmg'
      const sha256 = '5197755e24f3f11d354b8920b95dbaed20049ad4cea70656d2a7f7e98171a2c3'
      run('curl','--fail','--location','--silent','--show-error','--retry','2','--max-time','300','--output',dmg,source)
      if (createHash('sha256').update(readFileSync(dmg)).digest('hex') !== sha256) throw Error('PrusaSlicer 安装包校验失败')
      const mount = join(directory,'mounted')
      run('hdiutil','attach','-readonly','-nobrowse','-mountpoint',mount,dmg)
      try {
        run('codesign','--verify','--deep','--strict',join(mount,'PrusaSlicer.app'))
        mkdirSync(resolve('.local/print-tools'),{recursive:true})
        run('ditto',join(mount,'PrusaSlicer.app'),app)
      } finally { run('hdiutil','detach',mount) }
    })
    cli = join(app,bin)
  }
}
const help = spawnSync(cli || 'prusa-slicer',['--help'],{encoding:'utf8'})
if (!help.stdout?.includes('--export-gcode')) throw Error('请安装 PrusaSlicer 2.9.8 并将 CV_PRUSA_SLICER 指向 CLI 可执行文件。')
console.log(help.stdout.split('\n')[0], '打印计算环境检查通过')
