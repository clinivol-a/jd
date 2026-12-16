"""Offline numerical checks. No order, runtime data, clinical parameters or CAD fixtures."""
from pathlib import Path
import sys
import unittest
from unittest.mock import patch
from io import BytesIO

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'server/fea'))
import numpy as np
from skfem import MeshTet
from geometry import tetrahedralize, read_geometry, AnalysisError, area_vectors
from elasticity import solve
from report import Report, generate


def bar():
    m = MeshTet.init_tensor(*[np.linspace(0, L, 2) for L in (20.,5.,5.)])
    vertices = m.p.T
    facets = m.facets[:,m.boundary_facets()].T
    # Duplicate the STL vertices to exercise matching while retaining triangle IDs.
    tri = vertices[facets]
    obj = dict(objectId='bar',name='数值验证试件',model=dict(positions=tri.ravel().tolist(),
               indices=list(range(tri.size//3))))
    fixed = np.flatnonzero((tri[:,:,0] == 0).all(1)).tolist()
    loaded = np.flatnonzero((tri[:,:,0] == 20).all(1)).tolist()
    config = dict(objectId='bar',name='单轴拉伸',purpose='线弹性静力求解的解析解核验',notes='仅作数值验证。',
                  size=2., material=dict(name='测试材料',E=1000.,nu=0.),solver='direct',
                  loads=[dict(name='轴向力',type='force',value=25.,direction=[5.,0.,0.],faces=loaded)],
                  supports=[dict(name='端部固定',faces=fixed)])
    return obj, config


class Mechanics(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.mesh = tetrahedralize(bar()[0], 2.)['mesh']

    def test_closed_surface(self):
        obj, _ = bar()
        check = read_geometry(obj)[0]
        self.assertTrue(check['valid'])
        self.assertAlmostEqual(check['volume'], 500.)
        self.assertAlmostEqual(check['area'], 450.)
        ids = obj['model']['indices']
        ids.extend(ids[:3])
        self.assertEqual(read_geometry(obj)[0]['nonManifold'],3)
        del ids[-6:]
        self.assertEqual(read_geometry(obj)[0]['openEdges'],3)
        with self.assertRaises(AnalysisError):
            tetrahedralize(obj,2.)

    def test_refine_and_map(self):
        obj, _ = bar()
        coarse = tetrahedralize(obj,4.)['mesh']
        self.assertLess(len(coarse['elements']),len(self.mesh['elements']))
        for mesh in [coarse, self.mesh]:
            self.assertAlmostEqual(mesh['volume'],500.)
            self.assertTrue(0 < mesh['qualityMin'] <= mesh['qualityMean'] <= 1.)
            cells = np.array(mesh['elements']).reshape(-1,4)
            surface = np.array(mesh['surface']).reshape(-1,3)
            xyz = np.array(mesh['nodes']).reshape(-1,3)
            for f,i in zip(surface,mesh['surfaceElements'],strict=True):
                self.assertTrue(set(f) <= set(cells[i]))
            face_area = np.bincount(mesh['faceMap'],np.linalg.norm(area_vectors(xyz,surface),axis=1))
            np.testing.assert_allclose(sorted(face_area),[12.5]*4+[50.]*8)
        with self.assertRaises(AnalysisError):
            tetrahedralize(obj,.001)

    def test_exact_tension(self):
        # At nu=0, u=(Fx/(A E),0,0) satisfies the clamped end exactly.
        nodes = np.array(self.mesh['nodes']).reshape(-1,3)
        for method,F,E in [('direct',25.,1000.),('cg',25.,1000.),('direct',50.,1000.),('direct',25.,2000.)]:
            _, cfg = bar()
            cfg['solver'], cfg['loads'][0]['value'], cfg['material']['E'] = method, F, E
            sol = solve(cfg,self.mesh)
            stress = F/25.
            actual = np.array(sol['displacement']).reshape(-1,3)
            np.testing.assert_allclose(actual[:,0],stress*nodes[:,0]/E,atol=1e-9)
            np.testing.assert_allclose(actual[:,1:],0.,atol=1e-9)
            np.testing.assert_allclose(sol['stress'],stress,atol=1e-7)
            self.assertAlmostEqual(sol['maxDisplacement'],20*stress/E)
            self.assertLess(sol['residual'],1e-7)

    def test_simple_shear(self):
        # Exact affine shear u_y = gamma*x. Tractions on x=L and y=0,H
        # account for both symmetric off-diagonal stress components.
        obj, cfg = bar()
        triangles = np.array(obj['model']['positions']).reshape(-1, 3, 3)
        cfg['material']['nu'] = .3
        for y, sign in [(0., -1.), (5., 1.)]:
            faces = np.flatnonzero((triangles[:, :, 1] == y).all(1)).tolist()
            cfg['loads'].append(dict(type='force', value=100., direction=[sign, 0., 0.], faces=faces))
        cfg['loads'][0]['direction'] = [0., 1., 0.]
        sol = solve(cfg, self.mesh)
        x = np.array(self.mesh['nodes'])[::3]
        np.testing.assert_allclose(sol['displacement'][1::3], x * 2.6/1000, atol=1e-9)
        np.testing.assert_allclose(sol['stress'], np.sqrt(3.), atol=1e-8)

    def test_pressure(self):
        _, cfg = bar()
        cfg['loads'][0].update(type='pressure',value=1.)
        sol = solve(cfg,self.mesh)
        self.assertAlmostEqual(min(sol['displacement']),-.02)
        np.testing.assert_allclose(sol['stress'],1.,atol=1e-8)

    def test_invalid_inputs(self):
        for field,value in [('material',None),('material',dict(name='invalid',nu=.5,E=1000)),
                            ('material',dict(name='invalid',nu=.3,E=0)),('supports',[]),('loads',[]),
                            ('supports',[dict(faces=[100])]),('loads',[dict(type='force',value=1.,direction=[0,0,0],faces=[8])])]:
            _, cfg = bar()
            cfg[field] = value
            with self.assertRaises(AnalysisError):
                solve(cfg,self.mesh)

    def test_pdf(self):
        obj, cfg = bar()
        sol = solve(cfg,self.mesh)
        d = dict(object=obj, config=cfg, mesh=self.mesh, solution=sol,
                 meta=dict(taskId='QA-task',projectId='QA-project',taskName='静力分析试件',
                           businessNo='QA-BAR',designer='工程验证',cadVersion='QA',caseId='QA-axial'))
        obj['fileHash'] = 'ab' * 32
        pdf = BytesIO()
        with patch.object(Report, 'row', autospec=True, side_effect=Report.row) as draw:
            generate(d,pdf)
        rows = {key: value for (_, key, value), _ in draw.call_args_list}
        self.assertEqual(rows['项目名称'],d['meta']['taskName'])
        self.assertEqual(rows['获批 CAD 对象'],obj['name'])
        self.assertEqual(rows['工况'],cfg['name'])
        self.assertEqual(rows['分析目的'],cfg['purpose'])
        self.assertEqual(rows['工程说明'],cfg['notes'])
        self.assertIn('轴向力',rows['表面力'])
        self.assertIn('端部固定',rows['固定约束'])
        for internal in ('QA-task','QA-project','QA-axial',obj['fileHash']):
            self.assertNotIn(internal, ' '.join(rows.values()))
        self.assertTrue(pdf.getvalue().startswith(b'%PDF-'))
        self.assertGreaterEqual(pdf.getvalue().count(b'/Subtype /Image'),3)
        cfg.update(purpose='',notes='  ')
        cfg['supports'][0]['name']='固定约束'
        cfg['loads'][0]['name']='表面力'
        with patch.object(Report, 'row', autospec=True, side_effect=Report.row) as draw:
            generate(d,BytesIO())
        rows = {key: value for (_, key, value), _ in draw.call_args_list}
        self.assertNotIn('分析目的',rows)
        self.assertNotIn('工程说明',rows)
        for label in ('固定约束','表面力'):
            self.assertNotIn(label,rows[label])
        sol['maxStress'] = 0
        with self.assertRaises(AnalysisError):
            generate(d,pdf)


if __name__ == '__main__':
    unittest.main()
