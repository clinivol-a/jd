"""Task-local model fitting, assisted selection and hole repair on the saved mask grid."""
import math
import numpy as np
from scipy import ndimage, optimize, special
from skimage.draw import polygon
from voxel_masks import features, location, read_mask, segment


def train_model(sampled, request):
    """Fit a balanced binary logistic classifier using an explicit label mask."""
    mask = read_mask(request['basePath'], request['baseMask'], sampled.shape).ravel()
    grid = features(sampled).reshape(-1, 3)
    samples = []
    for value in [True, False]:
        indices = np.flatnonzero(mask == value)
        if indices.size < 4:
            raise ValueError('训练蒙版的前景或背景样本不足。')
        samples.append(grid[indices[::math.ceil(len(indices) / 24000)]])
    x = np.vstack(samples).astype(np.float64)
    y = np.arange(len(x)) < len(samples[0])
    weights = np.where(y, .5/len(samples[0]), .5/len(samples[1]))
    if np.linalg.norm(samples[0].mean(axis=0) - samples[1].mean(axis=0)) < 1e-5:
        raise ValueError('前景与背景特征过于接近，请选择其他训练蒙版。')

    def loss(beta):
        scores = x @ beta[:3] + beta[3]
        delta = weights * (special.expit(scores) - y)
        cost = weights @ (np.logaddexp(0, scores) - y * scores)
        return (cost + .0005 * beta[:3] @ beta[:3],
                np.r_[delta @ x + .001 * beta[:3], delta.sum()])

    fit = optimize.minimize(loss, np.zeros(4), jac=True, method='L-BFGS-B')
    if not fit.success or not np.isfinite(fit.x).all():
        raise ValueError('本次训练未收敛，请检查训练标注。')
    return {'algorithm':'local-logistic-v1', 'coefficients':fit.x.tolist(),
            'samples':len(x), 'iterations':int(fit.nit), 'sourceHash':request['baseMask']['sha256']}


def predict_model(sampled, spacing, step, model, operation):
    """Predict on an isotropic working grid, then restore the original mask axes."""
    spacing = np.array(spacing[::-1]) * step
    shape = np.array(sampled.shape)
    grid = np.maximum(2, np.rint((shape-1) * spacing / operation['resolution']).astype(int)+1)
    if grid.prod() > 12_000_000 or grid.max() > 1536:
        raise ValueError('重采样体积过大，请选用快速模式或缩小影像范围。')
    volume = ndimage.zoom(sampled, grid / shape, order=1)
    x = features(volume)
    coeffs = np.array(model['coefficients'], dtype=np.float32)
    # Only a locally installed, working CUDA device can be used; CPU always works.
    device = 'CPU'
    try:
        import cupy
        if not cupy.cuda.runtime.getDeviceCount():
            raise ImportError
        score = cupy.asnumpy(cupy.asarray(x) @ cupy.asarray(coeffs[:3])) + coeffs[3]
        device = 'CUDA'
    except Exception:
        score = x @ coeffs[:3] + coeffs[3]
    mask = ndimage.zoom(score, shape / grid, order=1) >= 0
    if mask.sum() < 4 or mask.all():
        raise ValueError('模型没有得到可用的分割结果，请调整模式或重新训练。')
    return mask, {'algorithm':model['algorithm'], 'samples':model['samples'], 'device':device,
                  'slice':int(mask.sum(axis=(1,2)).argmax()*step)}


def assisted(sampled, step, operation):
    """Use enclosed lasso pixels as class samples for the seeded classifier."""
    samples = {k:list(operation[k]) for k in ('foreground', 'background')}
    for region in operation['regions']:
        nodes = np.array(region['nodes'])
        z = region['slice']
        row, col = polygon(nodes[:,1]/step, nodes[:,0]/step, sampled.shape[1:])
        if not len(row):
            raise ValueError('套索区域太小，请重新绘制。')
        indices = np.linspace(0,len(row)-1,min(128,len(row)),dtype=int)
        samples[region['label']].extend([[int(col[i])*step,int(row[i])*step,z] for i in indices])
    mask, info = segment(sampled, step, {**operation, **samples})
    info['algorithm'] = 'lasso-gaussian-classifier-v1'
    return mask, info


def fill_regions(sampled, mask, step, operation):
    """Fill sealed volumes globally or brush-associated cavities on marked slices."""
    mode = operation['fillMode']
    result = mask.copy()
    if mode == 'global':
        radius = operation['gap']
        # Pad before closing to avoid eroding components touching an image edge.
        if radius:
            padded = np.pad(mask, radius+1)
            structure = ndimage.generate_binary_structure(3, 1)
            closed = ndimage.binary_closing(padded, structure=structure, iterations=radius)
            s = slice(radius+1, -radius-1)
            result |= closed[s, s, s]
        result = ndimage.binary_fill_holes(result, structure=np.ones((3,3,3)))
    else:
        radius = operation['diameter'] / 2
        points = [location(p, step, mask.shape) for p in operation['points']]
        for z in set(p[0] for p in points):
            labels, _ = ndimage.label(~mask[z], structure=np.ones((3,3)))
            border = np.unique(np.r_[labels[:,0],labels[:,-1],labels[0],labels[-1]])
            selected = set()
            for layer,y,x in points:
                if layer != z:
                    continue
                if labels[y,x] and labels[y,x] not in border:
                    selected.add(int(labels[y,x]))
                    continue
                # Seal small openings locally, never flood the exterior component.
                r = math.ceil(radius)
                sy,sx = slice(max(0,y-r),y+r+1),slice(max(0,x-r),x+r+1)
                yy,xx = np.ogrid[sy,sx]
                disk = (yy-y)**2 + (xx-x)**2 <= radius**2
                patch = mask[z,sy,sx]
                if not (patch & disk).any() or not disk.any():
                    continue
                sealed = ndimage.binary_fill_holes(patch | ~disk)
                if sealed[y-sy.start,x-sx.start]:
                    # Only add a bridge if both endpoints meet the original mask.
                    between = np.zeros_like(patch)
                    for axis in (0,1):
                        seen = np.maximum.accumulate(patch, axis=axis)
                        reverse = np.flip(np.maximum.accumulate(np.flip(patch,axis), axis=axis), axis)
                        between |= seen & reverse
                    result[z,sy,sx] |= between & disk
            result[z] |= np.isin(labels, list(selected))
        for p in operation['erasures']:
            z,y,x = location(p, step, mask.shape)
            r = math.ceil(radius)
            sy,sx = slice(max(0,y-r),y+r+1),slice(max(0,x-r),x+r+1)
            yy,xx = np.ogrid[sy,sx]
            disk = (yy-y)**2 + (xx-x)**2 <= radius**2
            result[z,sy,sx][disk] = mask[z,sy,sx][disk]
    result &= np.isfinite(sampled)
    if operation['protect']:
        # Reject any added component that would join two previously separate solids.
        labels, _ = ndimage.label(mask)
        added, count = ndimage.label(result & ~mask)
        if count:
            max_id = np.iinfo(labels.dtype).max
            adjacent = ndimage.generate_binary_structure(3, 1)
            low = ndimage.minimum_filter(np.where(labels, labels, max_id), footprint=adjacent)
            high = ndimage.maximum_filter(labels, footprint=adjacent)
            ids = np.arange(count+1)
            links = ndimage.minimum(low, added, ids) < ndimage.maximum(high, added, ids)
            links[0] = False
            result[links[added]] = False
    changes = (result & ~mask).sum(axis=(1,2))
    if not changes.any() or result.all():
        raise ValueError('未找到可填充的空洞，请调整闭合距离或标记位置。')
    return result, {'algorithm':'mask-fill-'+mode+'-v1', 'added':int(changes.sum()),
                    'slice':int(changes.argmax()*step)}



def predict_onnx(volume, step, series, model, operation):
    """Trusted local CT models with dynamic NCDHW inputs and voxelwise logits."""
    try:
        import onnxruntime as ort
    except ImportError as e:
        raise ValueError('请安装本地 ONNX 推理环境。') from e
    if series.get('modality') != 'CT':
        raise ValueError('此推理模型只接受 CT。')
    shape = np.array(volume.shape)
    spacing = np.array(series['spacing'][::-1])
    target = np.maximum(2, np.rint((shape-1) * spacing / operation['resolution']).astype(int)+1)
    if target.prod()>12_000_000 or target.max()>1536:
        raise ValueError('重采样范围过大，请切换快速模式或裁剪影像。')
    x = ndimage.zoom(volume, target/shape, order=1)
    if not np.isfinite(x).all():
        raise ValueError('输入包含无效灰度。')
    x = np.asarray((x-model['offset'])/model['scale'], dtype=np.float32)[None,None]
    providers = ['CPUExecutionProvider']
    if 'CUDAExecutionProvider' in ort.get_available_providers():
        providers.insert(0, 'CUDAExecutionProvider')
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 2
    try:
        session = ort.InferenceSession(model['path'], sess_options=opts, providers=providers)
        output = session.run(None, {session.get_inputs()[0].name:x})[0]
    except Exception as e:
        raise ValueError('本地模型推理失败，请核对输入维度和模型版本。') from e
    if (output.ndim!=5 or output.shape[0]!=1 or tuple(target)!=output.shape[2:] or
            model['channel']>=output.shape[1] or not np.isfinite(output).all()):
        raise ValueError('模型输出与影像网格或类别不匹配。')
    region = output[0,0]>0 if output.shape[1]==1 else output[0].argmax(axis=0)==model['channel']
    mask = ndimage.zoom(region, np.ceil(shape/step)/target, order=0)
    if mask.sum()<4 or mask.all():
        raise ValueError('模型未获得有效范围，请核对输入与选择的目标。')
    return mask, {'algorithm':'local-onnx-v1','device':session.get_providers()[0].removesuffix('ExecutionProvider'),
                  'slice':int(mask.sum(axis=(1,2)).argmax()*step)}
