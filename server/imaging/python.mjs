import {fileURLToPath} from 'node:url'

// Match the virtual environment created by pnpm imaging:setup, even when
// the integrated server was started from another working directory.
export function imagingPython(platform = process.platform, override = process.env.CV_IMAGING_PYTHON) {
  const binary = platform === 'win32' ? 'Scripts/python.exe' : 'bin/python3'
  return override || fileURLToPath(new URL('../../.local/imaging-python/' + binary, import.meta.url))
}
