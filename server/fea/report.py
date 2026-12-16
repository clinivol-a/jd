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
        self.label(41,730,title,22,bold=True)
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
        self.label(41,self.y,key,10,MUTED)
        for line in rows:
            self.room(14)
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
    title = '静力分析报告 · 本地测试' if meta.get('local') else '静力分析报告'
    metrics = [(41,'最大等效应力',sol['maxStress'],'MPa'),(314,'最大总位移',sol['maxDisplacement'],'mm')]
    charts_title = '应力与位移分布'
    fields = [(684,'等效应力  /  von Mises',sol['minStress'],sol['maxStress'],'MPa',vm),
              (368,'总位移',sol['minDisplacement'],sol['maxDisplacement'],'mm',mag)]
    rows = []

    def heading(label):
        rows.append((label, None))

    def row(key, value):
        rows.append((key, str(value or EMPTY)))

    heading('分析来源')
    if meta.get('local'):
        row('本地 STL 模型',obj['name']+'    /    模型坐标 · mm')
    else:
        # The header identifies the order and CAD version. Internal keys stay in the archive.
        row('项目名称',meta['taskName'])
        row('获批 CAD 对象',obj['name'])
    row('工况',cfg['name'])
    row('分析工程师',meta['designer'])
    stamp = datetime.fromisoformat(sol['time']).astimezone(timezone(timedelta(hours=8)))
    row('求解时间',stamp.strftime('%Y-%m-%d %H:%M:%S（北京时间）'))
    if (cfg.get('purpose') or '').strip():
        row('分析目的',cfg['purpose'])
    heading('材料与网格')
    mat=cfg['material']
    row('材料',f"{mat['name']}（均匀各向同性）    /    杨氏模量 {mat['E']:g} MPa    /    泊松比 {mat['nu']:g}")
    row('实体网格',f"四面体（TET4）    /    目标尺寸 {cfg['size']:.6g} mm    /    体积 {mesh['volume']:.6g} mm³")
    row('网格统计',f"{len(nodes):,} 节点    /    {len(stress):,} 单元    /    平均比质量最低 {mesh['qualityMin']:.5g}，均值 {mesh['qualityMean']:.5g}")
    heading('边界条件')
    areas=np.linalg.norm(area_vectors(nodes,surface),axis=1)
    for item in cfg['supports']+cfg['loads']:
        mask=np.isin(mesh['faceMap'], item['faces'])
        what = '固定约束'
        details = f'{len(np.unique(surface[mask]))} 节点，三个平移分量均为零'
        if item.get('type')=='pressure':
            what,details='表面压力',f"{item['value']:g} MPa，朝向实体内部"
        if item.get('type')=='force':
            d=np.asarray(item['direction'])
            direction=', '.join(f'{c:.5g}' for c in d/np.linalg.norm(d))
            what,details='表面力',f"{item['value']:g} N，单位方向 ({direction})"
        name = item['name'].strip()
        prefix = name+'    /    ' if name and name != what else ''
        row(what,f"{prefix}{len(item['faces'])} 个面，{areas[mask].sum():.6g} mm²    /    {details}")
    heading('求解与工程说明')
    row('求解方法',{'direct':'直接法', 'cg':'共轭梯度法'}[cfg['solver']])
    row('相对残差',f"{sol['residual']:.6g}")
    if (cfg.get('notes') or '').strip():
        row('工程说明',cfg['notes'])
    if mat['nu'] >= .49:
        row('请复核','泊松比接近 0.5，线性四面体可能发生体积锁定，位移可能偏小。')
    if sol['maxDisplacement']>.05*np.linalg.norm(np.ptp(nodes,axis=0)):
        row('请复核','位移超过包围盒对角线的 5%，请复核小变形假定是否适用。')
    row('计算局限','本次仅考虑单一实体、小变形和线弹性静载。局部应力峰值受网格与边界条件影响，需另行评估网格收敛性。本报告不作临床安全或制造判定。')

    # Determine the complete character set before measuring rows or embedding fonts.
    labels = [header, title, FOOTER, CONTINUATION, charts_title, ' – ', *FIELD_NOTES.values()]
    labels.extend(item[1] for item in metrics + fields)
    labels.extend(text for pair in rows for text in pair if text)
    doc=Report(destination,meta,header,''.join(labels))
    doc.page(title)
    for x,label,value,unit in metrics:
        doc.label(x,695,label,10,MUTED)
        doc.label(x,664,f'{value:.7g} {unit}',20,INK,bold=True)
    doc.y=643
    for key, value in rows:
        if value is None:
            doc.heading(key)
        else:
            doc.row(key, value)
    doc.pdf.showPage()
    doc.page(charts_title)
    for field in fields:
        doc.field(*field)
    doc.pdf.save()
    print('静力分析 PDF 已生成',flush=True)
