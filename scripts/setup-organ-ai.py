"""Install CliniVol's optional offline CT runtime inside the project only."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import venv

ROOT = Path(__file__).resolve().parents[1] / '.local' / 'organ-ai'
PYTHON = ROOT / 'venv' / 'bin' / 'python'
WEIGHTS = ROOT / 'weights'
PACKAGES = ['TotalSegmentator==2.18.0', 'nnunetv2==2.9.0', 'torch==2.10.0',
            'torchvision==0.25.0', 'pydicom==3.0.2', 'scikit-image==0.26.0', 'SimpleITK>=2.5,<3']
# Pin the public CT checkpoints as well as the runtime. No licensed tasks.
DIGESTS = {
    297: '1e38e40356adc2706a662e365405a97f862d62a7da65f6bf81d025aee1b979ac',
    291: '98c429f89fd9b3b08890fbb2b4c08c365ad4655fdcadb45efaa29380129fd890',
    292: '7022f71829ef00aa14d790a7667bc18eb1691f2fe5b0a38c475862abc84c2457',
    293: '189010ac67fec3f1704df7547306d0067eabaaf620e0a46a1bdd183afa0800e4',
    294: '655eb40de03aa3de7348b69d7569a1cc3a2dc7969a11c0d60a7331e07df11c28',
    295: 'a674364c60b304fbd56feccdd95f8d0fe0c45a5bfa1ef25815516e4dde04d3fc',
    117: '46330f87669b4351d966f0d963c749035d462b3e16738aba3e543fc75a01e8bb',
    299: 'a7383a312864522a8796e677569c73fdf73adca5ddc2b08613596db9c96d794d',
}


def register():
    from totalsegmentator.libs import download_pretrained_weights
    from totalsegmentator.map_tasks_config import TASK_ID_WEIGHTS_CONFIGS
    from totalsegmentator.map_to_binary import class_map
    import torch
    import torchvision
    import timm
    import SimpleITK
    import pydicom
    import skimage
    from importlib.metadata import version
    assert version('TotalSegmentator') == '2.18.0' and len(class_map['total']) == 117
    assert torch.__version__.split('+')[0] == '2.10.0'
    entries = {}
    for key, digest in DIGESTS.items():
        download_pretrained_weights(key)
        folder = WEIGHTS / TASK_ID_WEIGHTS_CONFIGS[key]['foldername']
        checkpoint, = folder.glob('*/fold_0/checkpoint_final.pth')
        with checkpoint.open('rb') as handle:
            if hashlib.file_digest(handle, 'sha256').hexdigest() != digest:
                raise RuntimeError(f'模型 {key} 校验失败。')
        files = [checkpoint] + [checkpoint.parents[1] / file for file in ('plans.json', 'dataset.json')]
        entries[key] = {str(p.relative_to(WEIGHTS)): p.stat().st_size for p in files}
    tmp = ROOT / 'installed.tmp'
    tmp.write_text(json.dumps(dict(version='2.18.0', datasets=entries)))
    tmp.replace(ROOT / 'installed.json')
    print('已核验 8 组 CT 权重。')


if __name__ == '__main__':
    if sys.version_info < (3, 11):
        sys.exit('器官模型需要 Python 3.11 或更新版本，建议使用 Python 3.12。')
    os.umask(0o077)
    WEIGHTS.mkdir(parents=True, exist_ok=True)
    os.environ.update(TOTALSEG_HOME_DIR=str(ROOT), TOTALSEG_WEIGHTS_PATH=str(WEIGHTS))
    if '--register' in sys.argv:
        register()
    else:
        uv = shutil.which('uv')
        if not PYTHON.exists():
            venv.create(ROOT / 'venv', with_pip=not uv)
        installer = [uv, 'pip', 'install', '--python', str(PYTHON)] if uv else [str(PYTHON), '-m', 'pip', 'install']
        subprocess.run(installer + PACKAGES, check=True)
        subprocess.run([PYTHON, __file__, '--register'], check=True)
