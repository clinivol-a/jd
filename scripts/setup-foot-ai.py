"""Install and verify FennecSeg limbs28 without downloading TotalSegmentator."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import venv
import zipfile

ROOT = Path(__file__).resolve().parents[1] / '.local' / 'organ-ai'
PYTHON = ROOT / 'venv' / 'bin' / 'python'
ARCHIVE = ROOT / 'fennec-src.zip'
WEIGHTS = ROOT / 'weights' / 'limbs28'
SOURCE = 'd3c768e0c668255ffd679d6c375ed9cdc76c8a03'
HUB = 'https://huggingface.co/amine0110/fennecseg/resolve/8efcf18822493fe0550ff4db1a23b9ff94848044/limbs28'
RUNTIME, MODEL = '0.4.0', '0.1.0'
PACKAGES = ['setuptools==84.2.1', 'torch==2.10.0', 'torchvision==0.25.0',
            'dynamic_network_architectures==0.4.4', 'safetensors==0.8.0',
            'pydicom==3.0.2', 'scikit-image==0.26.0', 'nibabel>=5,<6', 'SimpleITK>=2.5,<3']


def fetch(path, url, size, digest):
    def verify(file):
        with file.open('rb') as stream:
            if file.stat().st_size != size or hashlib.file_digest(stream, 'sha256').hexdigest() != digest:
                sys.exit(f'{path.name} 校验失败，请检查下载或移走损坏文件后重试。')

    if path.exists():
        verify(path)
        return
    with tempfile.TemporaryDirectory(dir=path.parent) as work:
        tmp = Path(work) / path.name
        subprocess.run(['curl', '-fsSL', '--proto', '=https', '--retry', '2',
                        '--max-time', '600', '--max-filesize', str(size), '-o', tmp, url], check=True)
        verify(tmp)
        tmp.replace(path)


def register():
    from importlib.metadata import distribution
    package = distribution('fennecseg')
    if package.version != RUNTIME:
        sys.exit(f'现有 FennecSeg 版本不符，需要 {RUNTIME}。')
    # An editable or previously installed package may share the same version.
    with zipfile.ZipFile(ARCHIVE) as source:
        prefix = f'FennecSeg-{SOURCE}/src/'
        for name in source.namelist():
            if name.startswith(prefix + 'fennecseg/') and name.endswith('.py'):
                if package.locate_file(name.removeprefix(prefix)).read_bytes() != source.read(name):
                    sys.exit('本地 FennecSeg 与固定版本源码不一致。')
    import fennecseg
    import nibabel
    import SimpleITK
    from pydicom.pixels import iter_pixels
    from skimage.measure import marching_cubes
    model = fennecseg.load(WEIGHTS, device='cpu')
    if model.manifest['version'] != MODEL or model.manifest['name'] != 'fennecseg-limbs28':
        sys.exit('足骨模型版本不符。')
    with tempfile.NamedTemporaryFile(mode='w', dir=ROOT, delete=False) as tmp:
        json.dump({'runtime': RUNTIME, 'version': MODEL}, tmp)
    Path(tmp.name).replace(ROOT / 'feet.json')
    print(f'FennecSeg {RUNTIME} · limbs28 {MODEL} 校验和本机加载通过。')


def install():
    WEIGHTS.mkdir(parents=True, exist_ok=True)
    fetch(ARCHIVE, f'https://codeload.github.com/pycadd/FennecSeg/zip/{SOURCE}', 25647738,
          '208dbb3da21c99a42672cb2450261979eafcb05a32673f7ac0725aa107b68120')
    fetch(WEIGHTS / 'model.json', f'{HUB}/model.json', 2091,
          '5ebb901045602d1eb6f007894b68f17b27b7eabb87241f3de9df0a428d88ee0b')
    fetch(WEIGHTS / 'weights.safetensors', f'{HUB}/weights.safetensors', 72018472,
          'b289767cbf9ea9b40dc6465b2c85696e5cfba50520dc9f53e02d85595490be4e')
    if '--register' in sys.argv:
        if Path(sys.prefix).resolve() != (ROOT / 'venv').resolve():
            sys.exit('请从项目根目录运行 pnpm run imaging:feet。')
        register()
        return
    uv = shutil.which('uv')
    if not PYTHON.exists():
        venv.create(ROOT / 'venv', with_pip=not uv)
    probe = 'from importlib.util import find_spec; print(int(find_spec("fennecseg") is not None))'
    if subprocess.check_output([PYTHON, '-c', probe]).strip() == b'0':
        installer = [uv, 'pip', 'install', '--python', PYTHON] if uv else [PYTHON, '-m', 'pip', 'install']
        subprocess.run(installer + PACKAGES, check=True)
        subprocess.run(installer + ['--no-deps', '--no-build-isolation', ARCHIVE], check=True)
    subprocess.run([PYTHON, '-B', __file__, '--register'], check=True)


if __name__ == '__main__':
    if sys.version_info < (3, 11):
        sys.exit('足骨模型需要 Python 3.11 或更新版本，建议使用 Python 3.12。')
    os.umask(0o077)
    install()
