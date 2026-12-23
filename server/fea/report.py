"""PDF made only from the locked computation inputs and corresponding fields."""
from datetime import datetime, timedelta, timezone
from pathlib import Path
import numpy as np
from PIL import Image
from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from report_fonts import register_fonts
from reportlab.pdfgen.canvas import Canvas
from geometry import require, area_vectors

INK, MUTED, GREEN, HAIR = '#182A2B', '#516767', '#0D7A5D', '#D9E3E1'
PALETTE = np.array([[49,54,149], [69,117,180], [116,173,209], [254,224,144],
                    [253,174,97], [244,109,67], [165,0,38]], dtype=float)
LOGO = Path(__file__).resolve().parents[2] / 'public/assets/clinivol-logo-light.png'


FOOTER = '线性静力分析   /   工程结果仅供专业复核'
CONTINUATION = '计算条件与说明（续）'
EMPTY = '未填写'
FIELD_NOTES = {'MPa': '未变形几何   /   单元应力，未作节点平滑', 'mm': '未变形几何   /   从节点位移向量插值得到总位移'}


def colors(t):
    s = np.clip(t, 0, 1)*6
    idx = np.minimum(s.astype(int), 5)
    return (PALETTE[idx]+(PALETTE[idx+1]-PALETTE[idx])*(s-idx)[..., None]).round().astype('uint8')


def normalize(t, low, high):
    if high-low < 1e-12*max(1,abs(high)):
        return np.full_like(t, .5)
    return (t-low)/(high-low)


def charts(nodes, surface, stress, displacement, solution):
    # Orthographic camera shared by both fields. The depth buffer keeps the
    # exterior visible; barycentric interpolation precedes displacement norm.
    eye = np.array([.55, -.78, .81])
    eye /= np.linalg.norm(eye)
    right = np.cross([0,0,1], eye)
    right /= np.linalg.norm(right)
    up = np.cross(eye, right)
    projected = nodes @ np.array([right, -up, eye]).T
    W, H = 1140, 614
    projected -= (projected.min(0)+projected.max(0))/2
    projected *= .94*min([W,H]/np.maximum(np.ptp(projected[:,:2], axis=0), 1e-12))
    projected[:,:2] += [W/2, H/2]
    depth = np.full((H,W), -np.inf)
    vm, mag = np.zeros((2,H,W))
    for i, tri in enumerate(surface):
        p = projected[tri]
        (ax,ay),(bx,by),(cx,cy) = p[:,:2]
        den = (by-cy)*(ax-cx) + (cx-bx)*(ay-cy)
        if abs(den) < 1e-10:
            continue
        l, t = np.floor(p[:,:2].min(0)).astype(int)
        r, b = np.ceil(p[:,:2].max(0)).astype(int)
        y,x = np.ogrid[t:b,l:r]
        a = ((by-cy)*(x-cx)+(cx-bx)*(y-cy))/den
        q = ((cy-ay)*(x-cx)+(ax-cx)*(y-cy))/den
        d = 1-a-q
        z = a*p[0,2]+q*p[1,2]+d*p[2,2]
        inside = (a>=-1e-9)&(q>=-1e-9)&(d>=-1e-9)&(z>depth[t:b,l:r])
        depth[t:b,l:r][inside] = z[inside]
        vm[t:b,l:r][inside] = stress[i]
        u = np.column_stack((a[inside],q[inside],d[inside])) @ displacement[tri]
        mag[t:b,l:r][inside] = np.linalg.norm(u, axis=1)
    visible = np.isfinite(depth)
    require(visible.any(), '未能投影计算网格，无法生成云图。')
    for label, data in [('Stress',vm),('Displacement',mag)]:
        rgb = np.full((H,W,3), 255, dtype=np.uint8)
        rgb[visible] = colors(normalize(data[visible], solution['min'+label], solution['max'+label]))
        yield ImageReader(Image.fromarray(rgb))


class Report:
    def __init__(self, path, meta, header, text):
        self.pdf = Canvas(str(path) if isinstance(path, Path) else path, pagesize=A4, pageCompression=1)
        self.font, self.bold = register_fonts(text)
        self.header = header
        self.pdf.setTitle('静力分析报告 · '+str(meta['businessNo']))
        self.pdf.setAuthor(str(meta['designer']))

    def label(self, x, y, text, size=10, color=INK, align='left', bold=False):
        p=self.pdf
        p.setFont(self.bold if bold else self.font, size)
        p.setFillColor(HexColor(color))
        draw = {'left': p.drawString, 'right': p.drawRightString, 'center':p.drawCentredString}
        draw[align](x,y,str(text))

    def line(self,y):
        self.pdf.setStrokeColor(HexColor(HAIR))
        self.pdf.setLineWidth(.6)
        self.pdf.line(41,y,554,y)

    def page(self, title):
        p=self.pdf
        p.drawImage(str(LOGO),41,781,78,24.4,mask='auto')
        self.label(554,787,self.header,10,MUTED,'right')
        self.line(768)
        self.label(41,730,title,min(22, 513 / max(1, pdfmetrics.stringWidth(title,self.bold,1))),bold=True)
        self.line(47)
        self.label(41,28,FOOTER,9,MUTED)
        self.label(554,28,f"{p.getPageNumber():02d}",10,GREEN,'right',bold=True)
        self.y=703

    def room(self, height):
        if self.y-height<55:
            self.pdf.showPage()
            self.page(CONTINUATION)

    def heading(self, title):
        self.room(56)
        self.y-=9
        self.label(41,self.y,title,13,GREEN,bold=True)
        self.y-=11
        self.line(self.y)
        self.y-=17

    def row(self, key, value):
        rows, buf, w=[], '', 0
        for c in str(value or EMPTY):
            add=pdfmetrics.stringWidth(c,self.font,10)
            if c=='\n' or w+add>410:
                rows.append(buf)
                buf,w='',0
            if c!='\n' and c.isprintable():
                buf+=c
                w+=add
        rows.append(buf)
        self.room(19)
        for index, line in enumerate(rows):
            page = self.pdf.getPageNumber()
            self.room(14)
            if index == 0 or (self.pdf.getPageNumber() != page and isinstance(self, AnalysisReport)):
                self.label(41,self.y,key,10,MUTED)
            self.label(142,self.y,line)
            self.y-=14
        self.y-=6

    def field(self, y, title, low, high, unit, image):
        self.label(41,y,title,14,GREEN,bold=True)
        self.label(554,y,f'{low:.7g} – {high:.7g} {unit}',11,INK,'right')
        self.line(y-11)
        self.pdf.drawImage(image,57,y-246,413,222.45)
        constant = high-low < 1e-12*max(1,abs(high))
        steps = 1 if constant else 6
        for j, rgb in enumerate(colors(np.full(180,.5) if constant else np.linspace(0,1,180))):
            self.pdf.setFillColorRGB(*(rgb/255))
            self.pdf.rect(463,y-230+j,10,1.1,fill=1,stroke=0)
        self.label(468,y-39,unit,9,INK,'center',bold=True)
        for j in range(steps+1):
            self.label(481,y-233+180*j/steps,f'{low+(high-low)*j/steps:.5g}',8,MUTED)
        self.label(41,y-266,FIELD_NOTES[unit],9,MUTED)


class AnalysisReport(Report):
    '''A4 layout for static analysis. The print report keeps its own page flow.'''

    def next_page(self, title):
        self.pdf.showPage()
        self.page(title)

    def heading(self, title):
        # Keep the heading with at least its first row or one table record.
        self.room(114)
        super().heading(title)

    def table(self, caption, columns, rows):
        '''Wrap every cell, keep a record together, repeat headers across pages.'''
        def lines(value, width):
            result, line, used = [], '', 0
            for char in str(value):
                advance = pdfmetrics.stringWidth(char, self.font, 9.5)
                if used + advance > width - 16 or char == '\n':
                    result.append(line)
                    line, used = '', 0
                if char.isprintable():
                    line += char
                    used += advance
            return result + [line]

        def draw_row(cells, height, header=False):
            x = 41
            if header:
                self.pdf.setFillColor(HexColor('#EDF4F2'))
                self.pdf.rect(x, self.y-height, 513, height, stroke=0, fill=1)
            for width, values in cells:
                start = self.y - height/2 + (len(values)-1)*6.5 - 3.5
                for i, value in enumerate(values):
                    self.label(x+8, start-13*i, value, 9.5, MUTED if header else INK, bold=header)
                x += width
            self.y -= height
            self.line(self.y)

        # A single string is a full-width message, not a made-up component.
        header = [(width, [label]) for width, label in columns]
        for index, row in enumerate(rows):
            cells = [(513, lines(row, 513))] if isinstance(row, str) else [
                (w, lines(value, w)) for (w, _), value in zip(columns, row, strict=True)]
            height = 12 + 13*max(len(v) for _, v in cells)
            if not index or self.y-height < 55:
                self.room(height + (42 if caption else 23))
                if caption:
                    self.label(41, self.y, caption, 10, bold=True)
                    self.y -= 10
                else:
                    self.y += 7
                draw_row(header, 22, True)
            draw_row(cells, height)
        self.y -= 18

    def summary(self, metrics):
        for x, (label, value) in zip((41, 314), metrics):
            self.label(x, 695, label, 10, MUTED)
            self.label(x, 664, value, 20, INK, bold=True)
        self.y = 643

    def patches(self, title, captions, image):
        self.room(184)
        self.label(41, self.y, title, 10, bold=True)
        self.y -= 140
        self.pdf.drawImage(image, 47, self.y, 500, 130)
        for x, caption, color in zip((172, 422), captions, ('#1664C0', '#D85829')):
            self.label(x, self.y-12, caption, 9.5, color, 'center', bold=True)
        self.y -= 35

    def trend(self, title, axis, series, sizes):
        '''Only connect observations at actual target sizes, from coarse to fine.'''
        self.room(173)
        self.label(41, self.y, title, 10, bold=True)
        self.y -= 35
        span = sizes[0] - sizes[-1]
        for left, (name, values) in zip((41, 305), series):
            self.label(left, self.y+12, name, 9.5, MUTED)
            low, high = min(values), max(values)
            # Do not magnify roundoff beyond the seven significant digits in the table.
            if f'{low:.7g}' == f'{high:.7g}':
                ys = np.full(len(values), .5)
                ticks = [(.5, f'{low:.7g}')]
            else:
                ys = (np.array(values)-low)/(high-low)
                ticks = [(t, f'{low+(high-low)*t:.6g}') for t in (0, .5, 1)]
                if len({label for _, label in ticks}) < 3:
                    ticks = [(0, f'{low:.7g}'), (1, f'{high:.7g}')]
            x0, bottom, width = left+62, self.y-83, 176
            for t, label in ticks:
                y = bottom+76*t
                self.label(x0-7, y-3, label, 8, MUTED, 'right')
                self.pdf.setLineWidth(.6)
                self.pdf.setStrokeColor(HexColor(HAIR))
                self.pdf.line(x0, y, x0+width, y)
            self.pdf.setLineWidth(1.35)
            self.pdf.setStrokeColor(HexColor(GREEN))
            points = [(x0+width*(sizes[0]-size)/span, bottom+76*t) for size, t in zip(sizes, ys)]
            for a, b in zip(points, points[1:]):
                self.pdf.line(*a, *b)
            last = -float('inf')
            for i, (x, y) in enumerate(points):
                self.pdf.setFillColor(HexColor(GREEN))
                self.pdf.circle(x, y, 2.6, stroke=0, fill=1)
                if (x-last >= 42 and x0+width-x >= 42) or i == len(points)-1:
                    self.label(x, bottom-14, f'{sizes[i]:.6g}', 8, MUTED, 'center')
                    last = x
            self.label(x0+width/2, bottom-30, axis, 9, MUTED, 'center')
        self.y -= 137


def boundary_blocks(nodes, surface, mesh, cfg):
    from report_boundary import boundary_image

    areas = np.linalg.norm(area_vectors(nodes, surface), axis=1)
    load_rows = []
    for item in cfg['loads']:
        mask = np.isin(mesh['faceMap'], item['faces'])
        if item['type'] == 'pressure':
            what, unit, direction = '表面压力', 'MPa', '沿面法向向内'
        else:
            d = np.asarray(item['direction'])
            what, unit = '表面力', 'N'
            direction = '(' + ', '.join(f'{c:.5g}' for c in d/np.linalg.norm(d)) + ')'
        load_rows.append((item['name'].strip() or what, what, f"{item['value']:g} {unit}",
                          direction, f"{len(item['faces'])} 面 / {areas[mask].sum():.6g} mm²"))
    yield ('table', '表 A.7.1    载荷', [(98, '载荷名称'), (68, '类型'), (78, '大小'),
                                    (126, '方向（单位向量）'), (143, '作用面 / 面积')], load_rows)
    for item in cfg['supports']:
        mask = np.isin(mesh['faceMap'], item['faces'])
        name = item['name'].strip()
        prefix = name+'    /    ' if name and name != '固定约束' else ''
        yield ('row', '固定约束', f"{prefix}{len(item['faces'])} 个面，{areas[mask].sum():.6g} mm²，"
               f"{len(np.unique(surface[mask]))} 个节点，三个平移分量均为零")
    yield ('patches', '图 A.7.2    固定方式与加载区域（分别选取视角，仅显示可见表面）',
           ['固定约束区域', '载荷施加区域'], boundary_image(mesh, cfg))
    yield ('table', '表 A.7.3    接触关系', [(148, '接触物体 1'), (148, '接触物体 2'), (217, '接触关系')],
           ['不适用。本次仅计算单一实体，未定义部件间接触。'])


def sensitivity_blocks(payload):
    cfg, sol = payload['config'], payload['solution']
    # The worker always takes the current point from the locked solution.
    by_size = {r['size']: (r['maxStress'], r['maxDisplacement']) for r in payload.get('sensitivity', [])}
    by_size[cfg['size']] = (sol['maxStress'], sol['maxDisplacement'])
    sizes = sorted(by_size, reverse=True)
    status = ('仅有一种目标网格尺寸的结果，尚无法判断网格收敛性。' if len(sizes) == 1 else
              f'同一工况下有 {len(sizes)} 种目标网格尺寸的结果。仅展示变化趋势，未自动判定收敛。')
    yield ('row', '验证状态', status)
    yield ('table', '表 A.9.1    网格尺寸与求解结果', [(97, '记录'), (117, '目标尺寸（mm）'),
                                             (152, '最大等效应力（MPa）'), (147, '最大总位移（mm）')],
           [('本次求解' if size == cfg['size'] else '历史求解', f'{size:.6g}', f'{by_size[size][0]:.7g}',
             f'{by_size[size][1]:.7g}') for size in sizes])
    if len(sizes) > 1:
        series = [(label, [by_size[size][index] for size in sizes])
                  for index, label in enumerate(['最大等效应力（MPa）', '最大总位移（mm）'])]
        yield ('trend', '图 A.9.2    网格敏感性分析', '目标网格尺寸（mm）', series, sizes)
    yield ('row', '比较条件', '同一分析实体、材料、载荷、约束和求解设置，仅改变目标网格尺寸。')

def generate(payload, destination):
    mesh, sol = payload['mesh'], payload['solution']
    cfg, meta, obj = payload['config'], payload['meta'], payload['object']
    nodes=np.asarray(mesh['nodes']).reshape(-1,3)
    surface=np.asarray(mesh['surface']).reshape(-1,3)
    stress=np.asarray(sol['stress'])
    displacement=np.asarray(sol['displacement']).reshape(-1,3)
    magnitude=np.linalg.norm(displacement,axis=1)
    require(np.isfinite(stress).all() and np.isfinite(displacement).all()
            and len(nodes)==len(displacement) and len(mesh['elements'])==4*len(stress)
            and np.allclose([stress.min(),stress.max(),magnitude.min(),magnitude.max()],
                            [sol['minStress'],sol['maxStress'],sol['minDisplacement'],sol['maxDisplacement']]),
            '求解结果与分析网格不匹配，请重新求解。')
    print('按实际单元应力和节点位移生成云图', flush=True)
    vm, mag = charts(nodes,surface,stress[mesh['surfaceElements']],displacement,sol)
    header = '本地测试   /   不用于正式审核' if meta.get('local') else f"{meta['businessNo']}   /   CAD {meta['cadVersion']}"
    captions = payload.get('labels') or {}
    title = captions.get('title', '静力分析报告') + (' · 本地测试' if meta.get('local') else '')
    stamp = datetime.fromisoformat(sol['time']).astimezone(timezone(timedelta(hours=8)))
    mat = cfg['material']
    dimensions = ' × '.join(f'{v:.6g}' for v in np.ptp(nodes, axis=0))
    method = {'direct': '直接法', 'cg': '共轭梯度法'}[cfg['solver']]
    source = [('row', '本地 STL 模型', obj['name']+'    /    模型坐标 · mm')] if meta.get('local') else [
        ('row', '项目名称', captions.get('projectName', meta['taskName'])),
        ('row', '获批 CAD 对象', obj['name']),
    ]
    # The appendix provides a reporting structure only. No case, material,
    # validation threshold or conclusion is imported from the reference example.
    sections = [
        ('summary', [('最大等效应力', f"{sol['maxStress']:.7g} MPa"), ('最大总位移', f"{sol['maxDisplacement']:.7g} mm")]),
        ('heading', '分析来源'),
        *source,
        ('row', '工况', captions.get('caseName', cfg['name'])),
        ('row', '分析工程师', meta['designer']),
        ('row', '求解时间', stamp.strftime('%Y-%m-%d %H:%M:%S（北京时间）')),
        ('heading', 'A.1  有限元分析目标'),
        ('row', '分析类型', '线性静力分析    /    单一实体，小变形'),
        ('row', '分析目的', cfg.get('purpose')),
        ('heading', 'A.2  分析软件'),
        ('row', '软件与求解器', 'CliniVol    /    ' + sol['solver']),
        ('row', '求解方法', f"{method}    /    相对残差 {sol['residual']:.6g}"),
        ('heading', 'A.3  参考标准'),
        ('row', '参考标准', captions.get('references')),
        ('row', '报告编排依据', '参照 T/CAMDI 045-2026 附录 A（资料性）的报告结构。'),
        ('heading', 'A.4  几何结构'),
        ('table', '表 A.4.1    几何结构', [(153, '模型名称'), (227, '包围盒尺寸 X × Y × Z（mm）'), (133, '体积（mm³）')],
         [(obj['name'], dimensions, f"{mesh['volume']:.7g}")]),
        ('row', '是否简化及说明', captions.get('simplification')),
        ('next_page', '网格、材料与边界条件'),
        ('heading', 'A.5  网格模型'),
        ('table', '表 A.5.1    网格模型', [(105, '部件名称'), (146, '网格类型'), (94, '目标尺寸（mm）'), (84, '单元数'), (84, '节点数')],
         [(obj['name'], '线性四面体（TET4）', f"{cfg['size']:.6g}", f"{len(stress):,}", f"{len(nodes):,}")]),
        ('row', '网格质量', f"平均比质量    /    最低 {mesh['qualityMin']:.5g}，均值 {mesh['qualityMean']:.5g}"),
        ('heading', 'A.6  材料参数'),
        ('table', '表 A.6.1    材料参数', [(107, '部件名称'), (133, '材料类型'), (100, '杨氏模量（MPa）'),
                                  (97, '杨氏模量（GPa）'), (76, '泊松比')],
         [(obj['name'], mat['name'], f"{mat['E']:.7g}", f"{mat['E']/1000:.7g}", f"{mat['nu']:.7g}")]),
        ('row', '材料模型', '均匀、各向同性、线弹性'),
        ('heading', 'A.7  边界条件'),
        *boundary_blocks(nodes, surface, mesh, cfg),
        ('next_page', 'A.8  输出结果'),
        ('label', 41, 696, '应力与位移分布', 13, GREEN, 'left', True),
        ('field', 664, '图 A.8.1    等效应力  /  von Mises', sol['minStress'], sol['maxStress'], 'MPa', vm),
        ('field', 358, '图 A.8.2    总位移', sol['minDisplacement'], sol['maxDisplacement'], 'mm', mag),
        ('next_page', '网格验证与结论'),
        ('heading', 'A.9  网格敏感性验证'),
        *sensitivity_blocks(payload),
        ('heading', 'A.10  结论与建议'),
        ('row', '结论与建议', captions.get('conclusion')),
        ('row', '工程说明', cfg.get('notes')),
    ]
    if mat['nu'] >= .49:
        sections.append(('row', '请复核', '泊松比接近 0.5，线性四面体可能发生体积锁定，位移可能偏小。'))
    if sol['maxDisplacement'] > .05*np.linalg.norm(np.ptp(nodes, axis=0)):
        sections.append(('row', '请复核', '位移超过包围盒对角线的 5%，请复核小变形假定是否适用。'))
    sections.append(('row', '计算局限', '本次仅考虑单一实体、小变形和线弹性静载。局部应力峰值受网格与边界条件影响，需另行评估网格收敛性。本报告不作临床安全或制造判定。'))

    # Include all table cells and wrapped text when subsetting the embedded CJK fonts.
    def strings(items):
        for item in items:
            if isinstance(item, str):
                yield item
            elif isinstance(item, (list, tuple)):
                yield from strings(item)

    text = ''.join(strings([header, title, FOOTER, CONTINUATION, ' – ', EMPTY, *FIELD_NOTES.values(), sections]))
    doc = AnalysisReport(destination, meta, header, text)
    doc.pdf.setTitle(title+' · '+str(meta['businessNo']))
    doc.page(title)
    for action, *values in sections:
        if action == 'row':
            values[1] = (values[1] or '').strip() or EMPTY
        getattr(doc, action)(*values)
    doc.pdf.save()
    print('静力分析 PDF 已生成', flush=True)
