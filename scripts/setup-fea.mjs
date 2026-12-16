import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

const localPython = (dir) => resolve('.local', dir, process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python3')
const imaging = localPython('imaging-python')
const base =
  process.env.CV_FEA_BASE_PYTHON ||
  (existsSync(imaging) ? imaging : process.platform === 'win32' ? 'python' : 'python3')
const python = localPython('fea-python')
function run(cmd, ...args) {
  const child = spawnSync(cmd, args, { stdio: 'inherit' })
  if (child.error) console.error(child.error.message)
  if (child.status !== 0) process.exit(child.status || 1)
}
if (!existsSync(python)) {
  run(base, '-c', 'import sys; assert sys.version_info >= (3,12), "请用 CV_FEA_BASE_PYTHON 指定 Python 3.12"')
  run(base, '-m', 'venv', resolve('.local/fea-python'))
}
run(
  python,
  '-m',
  'pip',
  'install',
  '--only-binary=:all:',
  '--disable-pip-version-check',
  '-r',
  'server/fea/requirements.txt',
)
run(
  python,
  '-c',
  'import gmsh, skfem, scipy, reportlab, PIL; print("Gmsh",gmsh.__version__,"scikit-fem",skfem.__version__,"SciPy",scipy.__version__)',
)
console.log('有限元独立运行环境检查通过。Gmsh 使用 GPLv2+ 许可，交付与发行前请核对许可条件。')
