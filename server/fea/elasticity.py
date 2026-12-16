"""P1 displacement finite elements, consistent surface tractions, element von Mises."""
import warnings
from datetime import datetime, timezone
import numpy as np
import scipy
from scipy.sparse import diags
from scipy.sparse.linalg import MatrixRankWarning, cg, spsolve
import skfem
from skfem import Basis, MeshTet, ElementTetP1, ElementVector, asm
from skfem.models.elasticity import lame_parameters, linear_elasticity
from limits import analysis_limits
from geometry import AnalysisError, area_vectors, require


def patch(faces, parent):
    ids = set(faces)
    require(len(ids) > 0 and ids.issubset(set(parent.tolist())),
            '网格中找不到对应受力面或固定面，请重新选择区域。')
    return np.isin(parent, list(ids))


def boundary_conditions(config, mesh, nodes):
    surface = np.array(mesh['surface'], dtype=int).reshape(-1, 3)
    parent = np.array(mesh['faceMap'], dtype=int)
    require(config['supports'], '请先添加固定约束以限制刚体运动。')
    require(config['loads'], '请先添加表面力或压力。')
    fixed = np.zeros(len(nodes), dtype=bool)
    for support in config['supports']:
        fixed[surface[patch(support['faces'], parent)]] = True
    require(fixed.any() and not fixed.all(), '请检查固定区域，实体必须保留自由节点。')
    require(np.linalg.matrix_rank(nodes[fixed] - nodes[fixed].mean(0)) >= 2,
            '固定点共线，不能限制刚体转动，请扩展约束区域。')
    rhs = np.zeros_like(nodes)
    for load in config['loads']:
        tri = surface[patch(load['faces'], parent)]
        value = load['value']
        require(value > 0 and np.isfinite(value), '载荷值必须为正数。')
        area_normal = area_vectors(nodes, tri)
        area = np.linalg.norm(area_normal, axis=1)
        require(np.all(area > 0) and not fixed[tri].all(),
                '载荷区域退化或完全固定，请重新选择受力区域。')
        if load['type'] == 'pressure':
            # area_normal includes area in mm². Positive pressure points inward.
            resultant = -value * area_normal
            unit = 'MPa'
        else:
            require(load['type'] == 'force', '载荷类型无效。')
            d = np.asarray(load['direction'], dtype=float)
            length = np.linalg.norm(d)
            require(d.shape == (3,) and np.isfinite(length) and length > 0, '请输入非零力方向。')
            resultant = area[:, None] / area.sum() * value * (d / length)
            unit = 'N'
        # Integral of each linear triangle shape function equals A/3.
        np.add.at(rhs, tri, resultant[:, None, :] / 3.)
        print(f'受力面积 {area.sum():.8g} mm²，载荷 {value:g} {unit}', flush=True)
    free = np.flatnonzero(~fixed.repeat(3))
    require(np.isfinite(rhs).all() and np.linalg.norm(rhs[~fixed]) > 0,
            '自由节点上的合力向量为零，请检查相互抵消或被完全约束的载荷。')
    print(f'固定节点 {fixed.sum()}，自由度 {len(free)}', flush=True)
    return free, rhs.ravel()


def solve(config, mesh, limits=None):
    limits = limits or analysis_limits()
    mat = config['material']
    require(mat and mat['name'].strip(), '请先为实体分配材料。')
    E, nu = mat['E'], mat['nu']
    require(np.isfinite([E, nu]).all() and E > 0 and -1 < nu < 0.5,
            '杨氏模量应大于零，泊松比应在 -1 和 0.5 之间。')
    method = config['solver']
    require(method in ('direct', 'cg'), '请选择直接法或共轭梯度法。')
    nodes = np.asarray(mesh['nodes'], dtype=float).reshape(-1, 3)
    cells = np.asarray(mesh['elements'], dtype=int).reshape(-1, 4)
    require(0 < len(nodes) <= limits['nodes'] and 0 < len(cells) <= limits['tets'], '网格超出本地求解限制。')
    free, rhs = boundary_conditions(config, mesh, nodes)
    solver = f"scikit-fem {skfem.__version__} / SciPy {scipy.__version__} " + ('SuperLU' if method == 'direct' else 'CG')
    print(f'{solver} · 组装 {len(cells)} 个 TET4 单元的刚度矩阵，E = {E:g} MPa，ν = {nu:g}', flush=True)
    if nu >= .49:
        print('泊松比接近 0.5，线性四面体可能发生体积锁定，位移可能偏小。', flush=True)
    model = MeshTet(np.ascontiguousarray(nodes.T), np.ascontiguousarray(cells.T), sort_t=False)
    basis = Basis(model, ElementVector(ElementTetP1()), intorder=1)
    require(np.array_equal(basis.nodal_dofs.T.ravel(), np.arange(rhs.size)), '自由度映射不一致。')
    lam, mu = lame_parameters(E, nu)
    matrix = asm(linear_elasticity(lam, mu), basis)
    A, b = matrix[free][:, free], rhs[free]
    require(np.all(np.isfinite(A.data)) and np.all(A.diagonal() > 0),
            '刚度矩阵异常，请检查材料和网格。')
    print('施加固定边界，求解稀疏线性方程组', flush=True)
    try:
        with warnings.catch_warnings():
            warnings.filterwarnings('error', category=MatrixRankWarning)
            if method == 'direct':
                u = spsolve(A, b, permc_spec='MMD_AT_PLUS_A', use_umfpack=False)
            else:
                u, status = cg(A, b, M=diags(1. / A.diagonal()), rtol=1e-9, atol=0., maxiter=4000)
                require(status == 0, '迭代未收敛，请检查固定约束、网格质量或改用直接法。')
    except (RuntimeError, MatrixRankWarning, np.linalg.LinAlgError) as exc:
        raise AnalysisError('刚度矩阵奇异，请检查未受约束的区域或网格质量。') from exc
    residual = np.linalg.norm(A @ u - b) / np.linalg.norm(b)
    require(np.isfinite(u).all() and np.isfinite(residual) and residual <= 1e-6 and u @ b > 0,
            '位移或相对残差异常，请检查刚体位移、材料与网格。')
    displacement = np.zeros_like(rhs)
    displacement[free] = u
    magnitude = np.linalg.norm(displacement.reshape(-1, 3), axis=1)
    # P1 gradients are constant per tetrahedron. Avoid surface/node smoothing.
    grad = basis.interpolate(displacement).grad[:, :, :, 0]
    epsilon = (grad + grad.swapaxes(0, 1)) * .5
    deviator = 2*mu * (epsilon - np.eye(3)[:, :, None]*np.trace(epsilon)/3)
    vm = np.sqrt(1.5 * np.sum(deviator**2, axis=(0,1)))
    require(len(vm) == len(cells) and np.isfinite(vm).all() and np.isfinite(magnitude).all(),
            '出现无效应力或位移，请检查材料、网格和边界条件。')
    print(f'自由节点相对残差 {residual:.5g}，最大位移 {magnitude.max():.9g} mm，'
          f'最大等效应力 {vm.max():.9g} MPa', flush=True)
    if magnitude.max() > .05*np.linalg.norm(np.ptp(nodes,axis=0)):
        print('位移超过包围盒对角线的 5%，请复核小变形假定是否适用。', flush=True)
    return dict(displacement=displacement.tolist(), stress=vm.tolist(),
                minStress=float(vm.min()), maxStress=float(vm.max()),
                minDisplacement=float(magnitude.min()), maxDisplacement=float(magnitude.max()),
                residual=float(residual), solver=solver, time=datetime.now(timezone.utc).isoformat(timespec='seconds'))
