"""Physical plate coordinates. No patching, rescaling, or replacement of the CAD solid."""
import math
import numpy as np
from manifold3d import Error, Manifold, Mesh64
from geometry import area_vectors, read_geometry


class PrintError(Exception):
    pass


def require(ok, msg):
    if not ok:
        raise PrintError(msg)


def place(vertices, instance):
    # Equivalent to THREE.Euler(x, y, z, 'XYZ') on column vectors.
    x, y, z = np.radians(instance['rotation'])
    sx, sy, sz = np.sin([x, y, z])
    cx, cy, cz = np.cos([x, y, z])
    rotation = (np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
                @ [[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]]
                @ [[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    v = vertices @ rotation.T
    lo, hi = v.min(0), v.max(0)
    anchor = (lo + hi) * .5
    anchor[2] = lo[2]
    return v - anchor + np.array(instance['position'])


def support_preview(solid, plan, lo, hi):
    """Ray cast support contact probes. Actual printable paths come from the slicer."""
    cfg = plan['settings']
    pitch, gap, layer = cfg['spacing'], cfg['gap'], cfg['layer']
    radius = max(2., pitch / 2)
    supports = []
    minimum = -math.cos(math.radians(cfg['angle']))

    def cast(x, y, manual_z=None):
        bottom = 0
        for hit in solid.ray_cast([x, y, -1], [x, y, hi[2]+1]):
            z = float(hit.position[2])
            if hit.normal[2] > 0:
                bottom = z + gap
            elif ((hit.normal[2] < minimum-1e-7 if manual_z is None else abs(z - manual_z) <= radius)
                  and z - gap - bottom >= layer
                  and not any(max(abs(x-u), abs(y-v), abs(z-w)) <= radius for u, v, w in plan['block'])):
                supports.append([float(x), float(y), bottom, z-gap, min(cfg['nozzle']*1.6, pitch*.8)])

    for x, y, z in plan['add']:
        if lo[0] <= x <= hi[0] and lo[1] <= y <= hi[1]:
            cast(x, y, z)
    if cfg['support']:
        for y in np.arange(lo[1]+pitch*.5, hi[1], pitch):
            for x in np.arange(lo[0]+pitch*.5, hi[0], pitch):
                cast(x, y)
    return supports


def inspect(plan, models):
    cfg = plan['settings']
    require(cfg['device'] in ('FDM-220', 'FDM-300') and cfg['material'] in ('PLA', 'PETG'),
            '当前设备或材料没有可靠的打印预设。')
    require(cfg['layer'] in (.1,.2,.3,.4) and cfg['nozzle'] in (.4,.6,.8), '请选择有效的喷嘴和层厚。')
    require(0 <= cfg['gap'] <= 1 and 2 <= cfg['spacing'] <= 12 and 20 <= cfg['angle'] <= 80
            and float(cfg['angle']).is_integer(),
            '支撑配置超出预设范围。')
    require(0 <= cfg['infill'] <= 100 and 10 <= cfg['speed'] <= 120 and 0 <= cfg['price'] <= 10000,
            '填充、速度或价格超出预设范围。')
    bed = np.array(cfg['bed'])
    require(np.all(bed == ([220,220,250] if cfg['device']=='FDM-220' else [300]*3)), '成型尺寸与设备不符。')
    issues, overhangs, probes, objects, instances = [], {}, [], [], plan['instances']
    if not instances:
        issues.append(dict(severity='error', message='请添加打印对象。'))
    if cfg['layer'] >= cfg['nozzle']:
        issues.append(dict(severity='error', message='请选用大于层厚的喷嘴直径。'))
    height = 0.
    total = 0
    originals = {}
    for inst in instances:
        oid = inst['objectId']
        if oid not in originals:
            model = next((m for m in models if m['objectId'] == oid), None)
            require(model is not None, '打印对象缺少对应的正式 CAD 几何。')
            originals[oid] = read_geometry(model, {'nodes': 200000, 'sourceFaces': 300000})
        check, src, faces = originals[oid]
        total += len(faces)
        require(total <= 500000, '当前方案超过 50 万个三角面，请减少打印件数。')
        v = place(src, inst)
        lo, hi = v.min(0), v.max(0)
        height = max(height, float(hi[2]))

        def issue(msg, ids=None, point=None, severity='error', kind=None):
            item = dict(severity=severity, message=msg, instanceId=inst['id'])
            if kind:
                item['kind'] = kind
            if ids is not None and len(ids):
                item['faces'] = list(map(int, ids[:5000]))
                if point is None:
                    point = v[faces[ids[0]]].mean(0)
            item['point'] = list(map(float, (lo+hi)/2 if point is None else point))
            issues.append(item)

        if not check['valid']:
            edges = np.sort(faces[:, [[0,1],[1,2],[2,0]]].reshape(-1,2), axis=1)
            _, index, count = np.unique(edges, axis=0, return_inverse=True, return_counts=True)
            bad = np.flatnonzero((count[index].reshape(-1,3) != 2).any(1) |
                                 (np.linalg.norm(area_vectors(v, faces), axis=1) < 1e-10))
            issue('请核对上游模型，'+check['message'].split('，无法')[0], bad)
            continue
        outside = ((v < -1e-5) | (v > bed + 1e-5)).any(1)
        if outside.any():
            issue('模型超出设备成型空间。', np.flatnonzero(outside[faces].any(1)), v[np.argmax(outside)])
        if lo[2] > 1e-5:
            issue('FDM 打印对象未贴底，请先放置到平台。', point=v[np.argmin(v[:,2])])
        solid = Manifold(Mesh64(np.ascontiguousarray(v), np.ascontiguousarray(faces, dtype=np.uint64)))
        if solid.status() != Error.NoError or solid.volume() <= 0:
            issue('实体无法参与布尔检查，请核查原始模型。')
            continue

        normals = area_vectors(v, faces)
        cosine = normals[:,2]/np.linalg.norm(normals, axis=1)
        supported = v[faces,2].max(axis=1) <= cfg['layer'] + 1e-6
        ids = np.flatnonzero((cosine < -math.cos(math.radians(cfg['angle'])) - 1e-7) & ~supported)
        overhangs[inst['id']] = ids.tolist()
        if not outside.any():
            probes += support_preview(solid, plan, lo, hi)
        if len(ids):
            issue(f'检测到可能需要支撑的区域，涉及 {len(ids)} 个三角面，请结合切片结果确认。', ids,
                  severity='info', kind='overhang')
        for other in objects:
            box_lo, box_hi = np.maximum(lo,other['lo']), np.minimum(hi,other['hi'])
            if np.any(box_lo > box_hi + cfg['nozzle']):
                continue
            collision = solid ^ other['solid']
            require(collision.status()==Error.NoError, '实体干涉计算失败，请核查原始模型。')
            if collision.volume() > 1e-8:
                bounds = np.array(collision.bounding_box()).reshape(2,3)
                hit = (v >= bounds[0]-1e-6).all(1) & (v <= bounds[1]+1e-6).all(1)
                issue('与「'+other['instance']['name']+'」存在实体干涉。', np.flatnonzero(hit[faces].any(1)),
                      bounds.mean(0))
            elif solid.min_gap(other['solid'], cfg['nozzle']) < cfg['nozzle']-1e-6:
                issue('对象间距小于喷嘴直径，请调整排布。', point=(box_lo+box_hi)/2)
        objects.append(dict(instance=inst, vertices=v, faces=faces, solid=solid, lo=lo, hi=hi))
    return (dict(issues=issues,overhangs=overhangs,supports=probes,height=height), objects)
