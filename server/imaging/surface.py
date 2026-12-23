"""Threshold the indexed source voxels and extract a physical LPS-mm surface.

Marching Cubes: https://scikit-image.org/docs/stable/api/skimage.measure.html
This is a basic workflow reconstruction, not a clinically validated segmentation.
"""
import json, math, os, struct
from pathlib import Path
import numpy as np
from scipy import ndimage
from skimage.measure import marching_cubes
from assisted_masks import predict_onnx, assisted, fill_regions, predict_model, train_model
from voxel_masks import edit_volume_mask, fill_hole, filter_mask, location, read_mask, segment, store_mask


def generate_surface(request, directory):
    def completed(stage):
        if (request.get('operation') or {}).get('tool') == 'compute':
            # Signal completed processing steps only. No estimated time or voxel data.
            print(f'step {stage}', flush=True)
    source = Path(request['sourceDirectory'])
    index = json.loads((source / 'manifest.json').read_text(encoding='utf-8'))
    series = request.get('sourceSeries') or next(s for s in index['series'] if s['id'] == request['seriesId'])
    if not series['usable'] or min(series[k] for k in ['x', 'y', 'z']) < 2:
        raise ValueError('当前序列不是有效三维数据。')
    volume = np.memmap(source / series['file'], dtype='<f4', mode='r', shape=(series['z'], series['y'], series['x']))
    method = request.get('method', 'auto')
    threshold = request.get('threshold')
    if threshold is not None and (not math.isfinite(threshold) or abs(threshold) > 1e7):
        raise ValueError('重建阈值无效。')
    kind = 'bone' if method == 'bone' or method == 'auto' and series.get('modality') == 'CT' else 'outer'
    initial = 300.0 if kind == 'bone' else float(series['min']) + (float(series['max']) - float(series['min'])) * .2
    level = float(threshold) if threshold is not None else initial
    operation = request.get('operation')
    step = request.get('samplingStep') or max(1, math.ceil(max(volume.shape) / 192))
    details = {'algorithm': 'threshold-largest-component-marching-cubes-v1'}
    anatomy = None
    if operation and operation['tool'] == 'ai' and request.get('anatomy'):
        from organ_inference import predict_anatomy
        anatomy, details = predict_anatomy(volume, series, request['anatomy'], directory)
    for attempt in range(8):
        sampled = np.asarray(volume[::step, ::step, ::step])
        if operation:
            kind = operation['tool']
            level = None
            if kind == 'dynamicGrow':
                seed = location(operation['point'], step, sampled.shape)
                value = float(sampled[seed])
                if not math.isfinite(value):
                    raise ValueError('种子点灰度无效，请重新选点。')
                low = value - operation.get('lowTolerance', operation.get('tolerance'))
                high = value + operation.get('highTolerance', operation.get('tolerance'))
                eligible = np.isfinite(sampled) & (sampled >= low) & (sampled <= high)
                if operation.get('singleSlice'):
                    eligible[:seed[0]] = False
                    eligible[seed[0]+1:] = False
                labels, _ = ndimage.label(eligible)
                mask = labels == labels[seed]
                if operation.get('fillHoles'):
                    if operation.get('singleSlice'):
                        mask[seed[0]] = ndimage.binary_fill_holes(mask[seed[0]])
                    else:
                        mask = ndimage.binary_fill_holes(mask)
                    mask &= np.isfinite(sampled)
                if mask.sum() < 4 or mask.all():
                    raise ValueError('灰度范围无法得到有效表面，请调整容差或重新选点。')
                details = {'algorithm': 'seeded-tolerance-6-v1', 'seedIntensity': value}
            elif kind in ('eraseSphere', 'sliceBrush', 'isolate', 'split', 'maskBoolean'):
                mask = read_mask(request['basePath'], request['baseMask'], sampled.shape)
                mask, details = edit_volume_mask(sampled, mask, series['spacing'], step, operation, request, series)
            elif kind in ('range', 'grow'):
                if operation.get('sourceMask'):
                    mask = read_mask(request['basePath'], request['baseMask'], sampled.shape)
                else:
                    mask = np.isfinite(sampled) & (sampled >= operation['low']) & (sampled <= operation['high'])
                if kind == 'range' and operation.get('excludeSlab'):
                    from mask_selection import exclude_scan_support
                    mask = exclude_scan_support(volume, mask, step)
                if kind == 'grow':
                    seed = location(operation['point'], step, sampled.shape)
                    if operation.get('singleSlice'):
                        mask = mask.copy()
                        mask[:seed[0]] = False
                        mask[seed[0]+1:] = False
                    neighbors = operation.get('neighbors', 6)
                    labels, _ = ndimage.label(mask, ndimage.generate_binary_structure(3, {6: 1, 18: 2, 26: 3}[neighbors]))
                    picked = labels[seed]
                    if not picked:
                        raise ValueError('种子点不在源蒙版内，请重新选点。' if operation.get('sourceMask') else '种子点不在阈值范围内，请重新选点或调整阈值。')
                    mask = labels == picked
                elif operation['filter'] != 'all':
                    mask, _ = filter_mask(sampled, mask, step, operation)
                if mask.sum() < 4 or mask.all():
                    raise ValueError('没有有效表面，请调整阈值范围。')
                details = {'algorithm': f'seeded-{neighbors}-v1' if kind == 'grow' else 'threshold-range-v1'}
            elif kind == 'compute':
                mask = read_mask(request['basePath'], request['baseMask'], sampled.shape)
                completed(1)
                details = {'algorithm': 'marching-cubes-v1'}
            elif kind in ('fill', 'maskFilter'):
                mask = read_mask(request['basePath'], request['baseMask'], sampled.shape)
                if kind == 'maskFilter':
                    mask, details = filter_mask(sampled, mask, step, operation)
                    if details.get('unchanged'):
                        return details
                elif operation.get('fillMode'):
                    mask, details = fill_regions(sampled, mask, step, operation)
                else:
                    mask, details = fill_hole(sampled, mask, step, operation['point'])
            elif kind == 'train':
                return train_model(sampled, request)
            elif anatomy is not None:
                mask = anatomy[::step, ::step, ::step]
            elif kind == 'ai' and request.get('onnx'):
                mask, details = predict_onnx(volume, step, series, request['onnx'], operation)
            elif kind == 'ai' and request.get('classifier'):
                mask, details = predict_model(sampled, series['spacing'], step, request['classifier'], operation)
            elif kind == 'assist' and operation.get('regions'):
                mask, details = assisted(sampled, step, operation)
            else:
                mask, details = segment(sampled, step, operation)
            if kind == 'ai':
                if series.get('modality') == 'CT' and (anatomy is None or request['anatomy']['task'] == 'limbs28'):
                    from mask_selection import exclude_scan_support
                    mask = exclude_scan_support(volume, mask, step)
                if not mask.any() or mask.all():
                    raise ValueError('当前工作网格未检出可用目标，请检查扫描范围。')
                if anatomy is not None:
                    details['slice'] = int(mask.sum(axis=(1, 2)).argmax() * step)
        else:
            mask = np.isfinite(sampled) & (sampled >= level)
            # Older archived jobs must replay their original largest-component selection.
            removed = 0
            if kind == 'bone' and series.get('modality') == 'CT' and request.get('excludeSlab'):
                from mask_selection import exclude_scan_support
                before = int(mask.sum())
                mask = exclude_scan_support(volume, mask, step)
                removed = before - int(mask.sum())
            labels, count = ndimage.label(mask)
            sizes = np.bincount(labels.ravel()); sizes[0] = 0
            largest = int(sizes.max()) if count else 0
            if largest < 32 and method == 'auto' and threshold is None and kind == 'bone':
                kind = 'outer'; level = max(float(series['min']) + .15 * (float(series['max']) - float(series['min'])), -250.0)
                continue
            if largest < 4 or largest == sampled.size:
                raise ValueError('当前阈值未得到有效非空表面，请调整阈值后重新生成。')
            if removed:
                details = {'algorithm': 'threshold-support-filtered-v1', 'supportVoxelsRemoved': removed}
            else:
                details = {'algorithm': 'threshold-largest-component-marching-cubes-v1'}
                mask = labels == int(sizes.argmax())
        quality = (operation or {}).get('quality', 'medium')
        field = np.pad(mask.astype(np.float32), 1)
        if quality == 'low':
            field = np.pad(field, [(0, int(n % 2 == 0)) for n in field.shape])
        if quality == 'high':
            field = ndimage.gaussian_filter(field, sigma=.45)
        vertices, faces, _, _ = marching_cubes(field, level=.5, step_size=2 if quality == 'low' else 1, allow_degenerate=False)
        if not len(faces):
            raise ValueError('表面提取结果为空。')
        if len(faces) <= 300000:
            break
        if operation and kind == 'compute':
            raise ValueError('网格超过 30 万面，请选择低质量。')
        if operation and kind == 'fill':
            raise ValueError('填充后超过三维表面复杂度上限，请选择其他区域。')
        if operation and kind == 'maskFilter':
            raise ValueError('过滤后超过三维表面复杂度上限，请调整过滤参数。')
        if request.get('baseMask'):
            raise ValueError('结果超过 30 万面，请减小操作区域。')
        step += max(1, math.ceil(step / 3))
    else:
        raise ValueError('模型复杂度超过当前预览上限，请调整分割参数。')
    completed(2)
    xyz = (vertices[:, ::-1].astype(np.float64) - 1) * step
    # The volume is traversed in L/P/S voxel order, but its NiBabel affine
    # maps those indices into RAS world space. Convert the origin as well.
    affine = np.diag([-1., -1., 1., 1.]) @ np.asarray(series['affine'], dtype=np.float64)
    xyz = xyz @ affine[:3, :3].T + affine[:3, 3]
    triangles = xyz[faces]
    signed_volume = np.einsum('ij,ij->i', triangles[:, 0], np.cross(triangles[:, 1], triangles[:, 2])).sum() / 6
    if signed_volume < 0:
        faces = faces[:, [0, 2, 1]]; triangles = xyz[faces]
    normals = np.cross(triangles[:, 1] - triangles[:, 0], triangles[:, 2] - triangles[:, 0])
    lengths = np.linalg.norm(normals, axis=1)
    good = np.isfinite(triangles).all(axis=(1, 2)) & (lengths > 1e-10)
    triangles, normals, lengths = triangles[good], normals[good], lengths[good]
    if not len(triangles):
        raise ValueError('表面不包含有效三角面。')
    completed(3)
    normals /= lengths[:, None]
    records = np.zeros(len(triangles), dtype=[('normal', '<f4', (3,)), ('vertices', '<f4', (3, 3)), ('attribute', '<u2')])
    records['normal'] = normals; records['vertices'] = triangles
    target = directory / 'surface.stl'; temp = directory / 'surface.stl.tmp'
    with open(temp, 'wb') as stream:
        stream.write(b'CliniVol basic voxel surface / LPS mm'.ljust(80, b'\0'))
        stream.write(struct.pack('<I', len(records))); stream.write(records.tobytes()); stream.flush(); os.fsync(stream.fileno())
    os.replace(temp, target)
    completed(4)
    if kind == 'split' and not operation.get('upper'):
        # Produce both sides in the same job so a failed cut publishes neither.
        other = directory / 'upper'
        other.mkdir(mode=0o700)
        details['upper'] = generate_surface({**request, 'operation': {**operation, 'upper': True}}, other)
    # The mask and sampled voxels share the same grid. Never infer intensities
    # from the reduced preview texture or the windowed display.
    metadata = store_mask(directory, mask)
    if not request.get('operation') or kind != 'compute':
        values = sampled[mask]
        values = values[np.isfinite(values)]
        if values.size:
            metadata['gray'] = {'mean': float(values.mean(dtype=np.float64)),
                                'std': float(values.std(dtype=np.float64)),
                                'min': float(values.min()), 'max': float(values.max())}
    return {**details, 'vertices': len(vertices), 'area': float(lengths.sum()/2), 'volume': abs(float(signed_volume)) if quality != 'low' else None, 'mask': metadata, 'method': kind, 'threshold': level,
            'samplingStep': step, 'triangles': len(records), 'units': 'mm', 'coordinateSystem': 'LPS',
            'affine': affine.tolist(), 'sourceShape': [series['x'], series['y'], series['z']],
            'bounds': [triangles.min(axis=(0, 1)).tolist(), triangles.max(axis=(0, 1)).tolist()]}
