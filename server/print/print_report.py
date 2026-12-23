"""Print preparation report rendered from locked CAD triangles and parsed toolpaths."""
from datetime import datetime, timedelta, timezone
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from reportlab.lib.colors import HexColor
from reportlab.lib.utils import ImageReader
from report import Report, INK, MUTED, GREEN, LOGO
from plate import require
from slicer import MATERIALS

COLORS = dict(outer='#007c72',inner='#218ad4',fill='#e79721',skin='#7360ca',support='#dd5377',travel='#93a6b5')
LABELS = dict(outer='外壁',inner='内壁',fill='填充',skin='顶底面',support='支撑',travel='空移动')
TITLE = '打印准备报告'
FOOTER = '非临床工程测试数据   /   仅供工艺复核，不代表生产完成或质量合格'
MORE = '打印准备报告（续）'
PLATE, PART = '打印平台与排布', '打印对象'
LAYER = '分层路径预览'
MARGIN = 41


def image(objects, bed, include_bed):
    """Oblique plate view with projected face shading and stable physical aspect ratio."""
    w, h = 1200, 660
    im = Image.new('RGB',(w,h),'#F5F8F8')
    draw = ImageDraw.Draw(im)
    x, y = bed[:2]
    zdir = np.array([.32,-.73,.92])
    zdir /= np.linalg.norm(zdir)
    right = np.cross([0,0,1],zdir)
    right /= np.linalg.norm(right)
    camera = np.array([right,-np.cross(zdir,right),zdir]).T
    plate = np.array([[0,0,0],[x,0,0],[x,y,0],[0,y,0]]) @ camera
    pieces = [body['vertices']@camera for body in objects]
    all_points = np.vstack(pieces + ([plate] if include_bed else []))
    center = (all_points.min(0)+all_points.max(0))/2
    scale = .9 * min(np.array([w,h])/np.maximum(np.ptp(all_points[:,:2],axis=0),1e-6))

    def project(arr):
        return ((arr[:,:2]-center[:2])*scale + [w/2,h/2]).round().astype(int)

    if include_bed:
        draw.polygon(project(plate).ravel().tolist(),fill='#E4ECEB',outline='#ACBDBD',width=3)
        for a in np.arange(10,x,10):
            for line in ([[a,0,0],[a,y,0]], [[0,a,0],[x,a,0]]):
                draw.line(project(line@camera).ravel().tolist(),fill='#C1D0CF',width=1 if a%50 else 2)
    for i in np.argsort([v[:,2].mean() for v in pieces]):
        vertices, faces = pieces[i], objects[i]['faces']
        tri = vertices[faces]
        normal = np.cross(tri[:,2]-tri[:,0],tri[:,1]-tri[:,0])
        normal /= np.maximum(np.linalg.norm(normal,axis=1,keepdims=True),1e-10)
        brightness = np.clip(.64+.36*(normal@np.array([-.22,-.46,.86])),.45,1)
        ink = (brightness[:,None]*[76,166,147]).astype('uint8')
        pixels = project(vertices)[faces].reshape(-1,6)
        for idx in np.argsort(tri[:,:,2].mean(1)):
            if normal[idx,2]>0:
                draw.polygon(pixels[idx].tolist(),fill=tuple(ink[idx]))
    return ImageReader(im)


def path_chart(layer):
    w,h = 2048,986
    im = Image.new('RGB',(w,h),'#F5F8F8')
    draw = ImageDraw.Draw(im)
    data = [(kind,np.reshape(xy,(-1,2))) for kind,xy in layer['paths']]
    points = np.vstack([p for k,p in data if k!='travel'])
    extent = np.maximum(np.ptp(points,axis=0),1e-6)
    center = (points.min(0)+points.max(0))/2
    scale = .95 * min([w,h]/extent)
    for kind,p in sorted(data,key=lambda path:path[0]!='travel'):
        coords = (p-center)*[scale,-scale]+[w/2,h/2]
        draw.line(coords.ravel().tolist(),fill=COLORS[kind],width=1 if kind=='travel' else 4)
    return ImageReader(im)


class PrintReport(Report):
    def page(self, title):
        pdf = self.pdf
        pdf.drawImage(str(LOGO),MARGIN,781,78,24.4,mask='auto')
        self.label(554,787,self.header,10,MUTED,'right')
        self.line(768)
        self.label(MARGIN,730,title,22,bold=True)
        self.line(47)
        self.label(MARGIN,28,FOOTER,9,MUTED)
        self.label(554,28,f'{pdf.getPageNumber():02d}',10,GREEN,'right',bold=True)
        self.y=703

    def room(self,height):
        if self.y-height<55:
            self.pdf.showPage()
            self.page(MORE)


def generate(data, objects, check):
    cfg, plan, meta, stats, layers = data['plan']['settings'],data['plan'],data['meta'],data['stats'],data['layers']
    require(len(layers)==stats['layers'] and layers and layers[-1]['z']==stats['height'], '打印报告缺少有效切片。')
    pages = [[],[]]
    first, second = pages
    stamp = datetime.fromisoformat(meta['generatedAt']).astimezone(timezone(timedelta(hours=8)))
    order = meta.get('orderNo') or meta['orderId']
    header = f"{order}   /   CAD {meta['cadVersion']}"
    versions = f"CAD {meta['cadVersion']}"
    if meta.get('feaVersion'):
        versions += f"   /   有限元 {meta['feaVersion']}"
    density,temp,bed_temp = MATERIALS[cfg['material']]
    size = ' × '.join(map(str,cfg['bed']))
    first.extend([
        ('工程与来源',None),
        ('项目',meta.get('taskName') or meta['projectId']),
        ('打印方案',f"{plan['name']}   /   {len(objects)} 件   /   {versions}"),
        ('工程师',f"{meta['engineer']}   /   {stamp:%Y-%m-%d %H:%M:%S}（北京时间）"),
        ('设备与材料',None),
        ('开发验证平台',f"FDM   /   {cfg['device']}   /   {size} mm"),
        ('材料预设',f"{cfg['material']}   /   线径 1.75 mm   /   密度 {density:g} g/cm³   /   {cfg['price']:g} 元/kg"),
        ('工艺参数',f"喷嘴 {cfg['nozzle']:g} mm   /   层厚 {cfg['layer']:g} mm   /   填充 {cfg['infill']:g}%   /   {cfg['speed']:g} mm/s"),
        ('温度预设',f"喷嘴 {temp} °C   /   热床 {bed_temp} °C"),
        ('实例排布',None),
    ])
    for i,body in enumerate(objects,1):
        inst=body['instance']
        model=next(o for o in data['models'] if o['objectId']==inst['objectId'])
        dims=' × '.join(f'{v:.3f}'.rstrip('0').rstrip('.') for v in body['hi']-body['lo'])
        angles=', '.join(f'{v:g}°' for v in inst['rotation'])
        pos=', '.join(f'{v:g}' for v in inst['position'])
        name=inst['name'] if inst['name']==model['name'] else inst['name']+'   /   '+model['name']
        first.append((f'打印对象 {i:02}',f'{name}   /   {dims} mm\n底部中心 ({pos}) mm   /   XYZ 旋转 ({angles})'))
    support_layers = sum(any(k=='support' for k,p in layer['paths']) for layer in layers)
    mins,secs = divmod(stats['seconds'],60)
    hour,mins = divmod(mins,60)
    duration = (f'{hour} h ' if hour else '')+f'{mins:02d} min {secs:02d} s'
    metrics = [('总层数',str(len(layers))),('耗材估算',f"{stats['grams']:g} g"),('预计用时',duration)]
    detail = next((i for i in sorted(range(len(layers)),key=lambda j:abs(j-(len(layers)-1)/2))
                   if any(k=='outer' for k,p in layers[i]['paths'])),0)
    subheader=f"第 {detail+1} / {len(layers)} 层   ·   Z {layers[detail]['z']:g} mm"
    issues = data.get('check', check)['issues']
    warnings = list(dict.fromkeys(i['message'] for i in issues if i['severity'] != 'info'))
    info = list(dict.fromkeys(i['message'] for i in issues if i['severity'] == 'info'))
    second.extend([
        ('切片信息',None),
        ('计算引擎',f"{stats['engine']}   /   FDM 工程测试预设"),
        ('构建高度',f"{len(layers)} 层   /   末层 {stats['height']:g} mm   /   模型高度 {check['height']:.3f} mm"),
        ('支撑设置',f"自动支撑{'开启' if cfg['support'] else '关闭'}   /   强制区 {len(plan['add'])}   /   禁止区 {len(plan['block'])}   /   含支撑路径 {support_layers} 层"),
        ('支撑参数',f"临界坡角 {cfg['angle']:g}°   /   间距 {cfg['spacing']:g} mm   /   接触间隙 {cfg['gap']:g} mm"),
        ('耗材与成本',f"{stats['filament']:g} mm   /   {stats['grams']:g} g   /   预计材料成本 {stats['cost']:.3f} 元"),
        ('检查与说明',None),
        ('模型检查','封闭性、成型范围及实例干涉检查通过。'),
    ])
    if warnings:
        second.append(('请复核',' '.join(warnings)))
    if info:
        second.append(('工程提示',' '.join(info)))
    if plan.get('notes','').strip():
        second.append(('工程说明',plan['notes']))
    second.append(('使用限制','耗时和耗材为切片估算，未验证设备、材料与固件。测试文件不得直接用于生产。'))
    text=''.join([header,TITLE,FOOTER,MORE,PLATE,PART,LAYER,subheader,str(metrics),str(pages),str(LABELS)])
    report=PrintReport(Path('report.pdf'),dict(businessNo=order,designer=meta['engineer']),header,text)
    pdf=report.pdf
    pdf.setTitle(TITLE+' · '+order)
    report.page(TITLE)
    for x,(label,value) in zip((41,175,338),metrics):
        report.label(x,696,label,10,MUTED)
        report.label(x,668,value,18,bold=True)
    for x,label,platform in [(41,PLATE,True),(303,PART,False)]:
        pdf.drawImage(image(objects,cfg['bed'],platform),x,508,251,138)
        report.label(x,491,label,10,MUTED)
    report.y=473
    for i,rows in enumerate(pages):
        if i:
            pdf.showPage()
            report.page(LAYER)
            report.label(554,730,subheader,10,GREEN,'right')
            pdf.drawImage(path_chart(layers[detail]),41,465,513,247)
            for j,(kind,label) in enumerate(LABELS.items()):
                x=41+j*85
                pdf.setFillColor(HexColor(COLORS[kind]))
                pdf.roundRect(x,442,9,9,2,stroke=0,fill=1)
                report.label(x+14,443,label,9,MUTED)
            report.y=419
        for key,value in rows:
            if value is None:
                report.heading(key)
            else:
                report.row(key,value)
    count = pdf.getPageNumber()
    pdf.save()
    return count
