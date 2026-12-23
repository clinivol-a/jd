"""Offline CT inference. The service supplies a registered model, never a client path."""
import json
import os
import sys
import numpy as np
import nibabel as nib


def predict_anatomy(volume, series, model, directory):
    affine = np.asarray(series['affine'], dtype=np.float64)
    if (series.get('modality') != 'CT' or series.get('units', 'mm') != 'mm'
            or affine.shape != (4, 4) or not np.isfinite(affine).all()
            or abs(np.linalg.det(affine[:3, :3])) < 1e-8):
        raise ValueError('请选择空间信息完整的 CT 序列。')
    task, fast = model['task'], model['fast']
    if task not in ('total', 'lung_vessels', 'body', 'limbs28') or (fast and task != 'total'):
        raise ValueError('不支持此模型或分辨率。')
    # The source is packed Z/Y/X. Its supplied affine maps X/Y/Z to RAS mm.
    xyz = volume.transpose(2, 1, 0)
    size = np.array(xyz.shape) * np.linalg.norm(affine[:3, :3], axis=0)
    grid = np.ceil(size / (3 if fast else 1.5))
    if xyz.size > 256_000_000 or grid.prod() > 64_000_000 or grid.max() > 1536:
        raise ValueError('当前序列超出本地推理容量，请裁剪范围或使用快速模式。')
    # Run in a dedicated, short-lived worker. Do not share config, temporary
    # volumes or counters with another account, or attempt online downloads.
    home = directory / 'inference'
    home.mkdir(mode=0o700)
    (home / 'config.json').write_text(json.dumps(dict(
        totalseg_id='local', send_usage_stats=False, statistics_disclaimer_shown=True, prediction_counter=0)))
    os.environ.update(TOTALSEG_HOME_DIR=str(home), MPLCONFIGDIR=str(home),
                      HF_HUB_OFFLINE='1', nnUNet_compile='false', PYTORCH_ENABLE_MPS_FALLBACK='1')
    import tempfile
    # Keep CT scratch files here, but leave TMPDIR short for child-process Unix sockets.
    tempfile.tempdir = str(home)

    def offline(event, args):
        if event == 'socket.getaddrinfo' or (event == 'socket.connect' and isinstance(args[1], tuple)):
            raise PermissionError('offline inference')
    sys.addaudithook(offline)

    import torch
    if task == 'limbs28':
        from foot_inference import predict_foot
        return predict_foot(xyz, affine, model['labels'])
    from totalsegmentator import python_api
    from totalsegmentator.map_to_binary import class_map
    from totalsegmentator.map_tasks_config import TASK_ID_WEIGHTS_CONFIGS
    from totalsegmentator.config import get_weights_dir

    def require_local(task_id):
        path = get_weights_dir() / TASK_ID_WEIGHTS_CONFIGS[task_id]['foldername']
        if not any(path.glob('*/fold_0/checkpoint_final.pth')):
            raise ValueError('本地模型文件缺失，请重新安装器官模型。')

    python_api.download_pretrained_weights = require_local
    # This worker owns one volume. nnU-Net's sequential path avoids an extra
    # process pool, long macOS socket names and orphan jobs on cancellation.
    python_api.setup_nnunet()
    from totalsegmentator import nnunet

    class SingleVolumePredictor(nnunet.nnUNetPredictor):
        def predict_from_files(self, source, destination, **kwargs):
            return self.predict_from_files_sequential(
                source, destination, save_probabilities=False, overwrite=True)

    nnunet.nnUNetPredictor = SingleVolumePredictor
    device = 'cpu'
    if os.environ.get('CV_ORGAN_DEVICE') != 'cpu':
        if torch.cuda.is_available():
            device = 'gpu'
        elif torch.backends.mps.is_available():
            device = 'mps'
    kwargs = {}
    if task == 'total' and not fast:
        kwargs['roi_subset'] = [class_map[task][i] for i in model['labels']]
    try:
        result = python_api.totalsegmentator(
            nib.Nifti1Image(xyz, affine), task=task, fast=fast, ml=True,
            robust_crop=True, device=device, quiet=True, skip_saving=True,
            nr_thr_saving=1, nr_thr_resamp=1, **kwargs)
    except (RuntimeError, MemoryError) as error:
        raise ValueError('本地推理未完成，请检查模型环境或缩小影像范围。') from error
    if result.shape != xyz.shape or not np.allclose(result.affine, affine, atol=1e-3):
        raise ValueError('模型输出空间与原始序列不一致，已停止生成。')
    selected = np.isin(np.asarray(result.dataobj), model['labels'])
    if not selected.any() or selected.all():
        raise ValueError('当前序列未检出有效目标，请核对影像范围和分割目标。')
    return selected.transpose(2, 1, 0), {
        'algorithm': 'totalsegmentator-' + task, 'device': 'CUDA' if device == 'gpu' else device.upper(),
        'modelVersion': '2.18.0', 'labelIds': model['labels']}
