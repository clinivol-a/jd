"""First-order tetrahedra on the exact STL surface, preserving CAD face IDs."""
from collections import defaultdict
from itertools import combinations
import numpy as np
from limits import analysis_limits


MAX_NODES = analysis_limits()['nodes']
MAX_TETS = analysis_limits()['tets']
SIZE_ERROR = '预计网格超出本地计算预算，请增大目标单元尺寸或选择更简单的实体。'


class AnalysisError(Exception):
    pass


def require(ok, message):
    if not ok:
        raise AnalysisError(message)


def area_vectors(points, faces):
    a, b, c = points[faces].transpose(1, 0, 2)
    return np.cross(b - a, c - a) * 0.5


def read_geometry(obj, limits=None):
    limits = limits or analysis_limits()
    model = obj['model']
    pos = np.asarray(model['positions'], dtype=float).reshape(-1, 3)
    ids = np.asarray(model['indices'], dtype=np.int64).reshape(-1, 3)
    require(pos.size and ids.size and np.isfinite(pos).all() and ids.min() >= 0
            and ids.max() < len(pos), 'CAD 模型为空或包含无效坐标，请核对正式成果。')
    require(len(ids) <= limits['sourceFaces'], f"模型超过 {limits['sourceFaces']:,} 面，请选用更精简的模型。")
    # Weld only identical vertices. No tolerance healing, decimation or hole filling.
    points, inverse = np.unique(pos[ids.ravel()], axis=0, return_inverse=True)
    faces = inverse.reshape(-1, 3)
    lo, hi = points.min(0), points.max(0)
    area = np.linalg.norm(area_vectors(points, faces), axis=1)
    degenerate = int(np.count_nonzero(area <= np.linalg.norm(hi - lo)**2 * 1e-14))
    edges = defaultdict(list)
    for i, (a, b, c) in enumerate(faces.tolist()):
        for u, v in ((a, b), (b, c), (c, a)):
            edges[min(u, v), max(u, v)].append((i, u < v))
    open_edges = sum(len(edge) == 1 for edge in edges.values())
    non_manifold = sum(len(edge) > 2 for edge in edges.values())
    volume = 0.
    errors = []
    if open_edges:
        errors.append(f'存在 {open_edges} 条开放边')
    if non_manifold:
        errors.append(f'存在 {non_manifold} 条非流形边')
    if degenerate:
        errors.append(f'存在 {degenerate} 个退化面')
    if not errors:
        # Propagate an orientation over one connected shell, independent of STL winding.
        adjacency = defaultdict(list)
        for (i, u), (j, v) in edges.values():
            adjacency[i].append((j, u == v))
            adjacency[j].append((i, u == v))
        flip = {0: False}
        pending = [0]
        while pending:
            i = pending.pop()
            for j, toggle in adjacency[i]:
                reverse = flip[i] ^ toggle
                if j not in flip:
                    flip[j] = reverse
                    pending.append(j)
                elif flip[j] != reverse:
                    raise AnalysisError('当前表面无法统一法向，请核对 CAD 模型。')
        if len(flip) != len(faces):
            errors.append('包含多个独立封闭表面，首版仅支持单一连续外壳')
        else:
            # A vertex may pinch the surface even with exactly two triangles
            # per edge. Its incident triangles must form a single cyclic fan.
            links = defaultdict(lambda: defaultdict(list))
            for a, b, c in faces.tolist():
                for v, i, j in ((a, b, c), (b, c, a), (c, a, b)):
                    links[v][i].append(j)
                    links[v][j].append(i)
            for fan in links.values():
                seen = set()
                stack = [next(iter(fan))]
                while stack:
                    i = stack.pop()
                    if i not in seen:
                        seen.add(i)
                        stack.extend(fan[i])
                if len(seen) != len(fan):
                    errors.append('存在非流形顶点')
                    break
            reverse = np.array([flip[i] for i in range(len(faces))])
            faces[reverse] = faces[reverse, ::-1]
            signed = np.einsum('ij,ij->', points[faces[:, 0]] - lo,
                               area_vectors(points, faces)) / 3
            volume = abs(float(signed))
            if signed < 0:
                faces = faces[:, ::-1]
            if volume <= np.linalg.norm(hi - lo)**3 * 1e-14:
                errors.append('有效体积为零或过小')
    if len(points) > limits['nodes']:
        errors.append(f"原表面节点超过本地上限 {limits['nodes']:,}")
    message = '，'.join(errors) + '，无法生成实体计算网格。' if errors else '单一封闭表面，基础几何检查通过。'
    return dict(valid=not errors, message=message, volume=volume, area=float(area.sum()),
                bounds=np.r_[lo, hi].tolist(), openEdges=open_edges, nonManifold=non_manifold,
                degenerate=degenerate), points, faces


def subdivide(points, faces, h, max_nodes=MAX_NODES):
    # Longest-edge bisection splits each shared edge identically on both sides.
    # Every child is coplanar with its parent; each face retains a unique source.
    xyz = list(points)
    midpoints, triangles, sources = {}, [], []
    stack = [(i, t) for i, t in enumerate(faces.tolist())]
    while stack:
        i, (a, b, c) = stack.pop()
        lengths = [(float((xyz[v]-xyz[u]) @ (xyz[v]-xyz[u])), (min(u,v), max(u,v)), u,v,w)
                   for u,v,w in ((a,b,c),(b,c,a),(c,a,b))]
        distance2, edge, u, v, w = max(lengths)
        if distance2 <= 2.01*h*h:
            triangles.append([a,b,c])
            sources.append(i)
        else:
            if edge not in midpoints:
                require(len(xyz) < max_nodes, SIZE_ERROR)
                midpoints[edge] = len(xyz)
                xyz.append((xyz[u] + xyz[v]) * 0.5)
            m = midpoints[edge]
            stack.extend(((i,[u,m,w]), (i,[m,v,w])))
    return np.asarray(xyz), np.asarray(triangles), np.asarray(sources)


def tetrahedralize(obj, size, limits=None):
    import gmsh
    limits = limits or analysis_limits()
    max_nodes, max_tets = limits['nodes'], limits['tets']
    check, points, faces = read_geometry(obj, limits)
    require(check['valid'], check['message'])
    require(np.isfinite(size) and size > 0, '请输入有效的目标单元尺寸。')
    require(size > (check['volume']/max_nodes)**(1/3) and size > (check['area']/(2*max_nodes))**.5,
            SIZE_ERROR)
    print(f"原始表面 {len(faces)} 面，体积 {check['volume']:.7g} mm³，目标尺寸 {size:g} mm", flush=True)
    pts, boundary, sources = subdivide(points, faces, size, max_nodes)
    print(f'Gmsh {gmsh.__version__} · 按 {len(boundary)} 个边界面建立四面体网格', flush=True)
    gmsh.initialize(readConfigFiles=False)
    try:
        for key, value in [('General.Terminal', 0), ('General.NumThreads', 1),
                           ('Mesh.MeshOnlyEmpty', 1), ('Mesh.MeshSizeMax', size),
                           ('Mesh.MeshSizeExtendFromBoundary', 0), ('Mesh.RandomSeed', 1)]:
            gmsh.option.setNumber(key, value)
        g = gmsh.model
        g.add('solid')
        g.addDiscreteEntity(2, 1)
        g.mesh.addNodes(2, 1, np.arange(1, len(pts)+1), pts.ravel())
        g.mesh.addElementsByType(1, 2, [], boundary.ravel()+1)
        g.geo.addVolume([g.geo.addSurfaceLoop([1])])
        g.geo.synchronize()
        g.mesh.generate(3)
        tags, coords, _ = g.mesh.getNodes()
        cells = g.mesh.getElementsByType(4)[1].reshape(-1, 4)
    except Exception as exc:
        detail = str(exc)
        print(f'Gmsh: {detail[:600]}', flush=True)
        if 'intersect' in detail.lower() or 'overlapping facets' in detail.lower():
            raise AnalysisError('体网格生成检测到边界相交，请修复相交区域后重新载入。') from exc
        raise AnalysisError('Gmsh 无法剖分此实体，请核对自交面、薄壁和目标单元尺寸。') from exc
    finally:
        gmsh.finalize()
    require(0 < len(tags) <= max_nodes and 0 < len(cells) <= max_tets, SIZE_ERROR)
    # Map Gmsh tags to contiguous array indices without assuming solver ordering.
    order = tags.argsort()
    nodes = coords.reshape(-1, 3)[order]
    tets = np.searchsorted(tags[order], cells)
    require(len(np.unique(tets)) == len(nodes), '网格存在未连接的节点，请检查模型或调整尺寸。')
    tet_points = nodes[tets]
    jac = np.linalg.det(tet_points[:, 1:] - tet_points[:, :1])
    require(np.all(np.isfinite(jac)) and np.all(jac > 0), '检测到翻转或零体积单元，请调整网格尺寸。')
    volumes = jac/6
    edge_sum = sum(np.sum((tet_points[:, a] - tet_points[:, b])**2, axis=1)
                   for a, b in combinations(range(4), 2))
    quality = 12*(3*volumes)**(2/3)/edge_sum
    require(quality.min() > 1e-6, '体网格中存在严重畸变的单元，请检查模型或调整网格尺寸。')
    require(np.isclose(volumes.sum(), check['volume'], rtol=1e-7, atol=1e-10),
            '体网格与 CAD 体积不一致，请检查模型自交或内部结构。')
    # Boundary accountability: each original sub-triangle must be an exterior
    # facet of exactly one tetrahedron; refuse any unexpected remeshing.
    by_coord = {tuple(p): i for i, p in enumerate(nodes)}
    remapped = np.array([by_coord.get(tuple(p), -1) for p in pts])
    mapping_error = '无法将边界区域映射到新网格，请检查实体或重新选择分析区域。'
    require(remapped.min() >= 0, mapping_error)
    outer = {}
    for i, tet in enumerate(tets.tolist()):
        for f in combinations(sorted(tet), 3):
            if f in outer:
                del outer[f]
            else:
                outer[f] = i
    surface = remapped[boundary]
    owners = [outer.get(tuple(sorted(tri)), -1) for tri in surface.tolist()]
    require(len(outer) == len(surface) and min(owners) >= 0, mapping_error)
    print(f'有效节点 {len(nodes)}，四面体 {len(tets)}，最小平均比质量 {quality.min():.5g}', flush=True)
    return dict(check=check, mesh=dict(nodes=nodes.ravel().tolist(), elements=tets.ravel().tolist(),
            surface=surface.ravel().tolist(), surfaceElements=owners, faceMap=sources.tolist(),
            qualityMin=float(quality.min()), qualityMean=float(quality.mean()), volume=float(volumes.sum())))
