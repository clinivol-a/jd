import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {imagingPython} from './python.mjs'

// Use the same interpreter and compiled extensions as the CT and mask workers.
// A venv copied from a different machine can exist but fail to import them.
export async function imagingReady(python = imagingPython()) {
  try {
    await promisify(execFile)(python, ['-c',
      'import numpy, pydicom, nibabel, SimpleITK, pylibjpeg, PIL, pypdf; from scipy import ndimage; from skimage.measure import marching_cubes; from pydicom.pixels import iter_pixels'
    ], {timeout:30000, windowsHide:true})
    return true
  } catch {
    return false
  }
}
