"""Build a private 3MF plate with support modifier volumes, slice and read back ASCII G-code."""
from pathlib import Path
import os
import re
import subprocess
from zipfile import ZipFile, ZIP_DEFLATED
import numpy as np
from manifold3d import Manifold
from plate import require

# Isolated engineering presets, not validated for any physical printer.
MATERIALS = {'PLA': (1.24, 210, 60), 'PETG': (1.27, 240, 80)}
MIME = """<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>
</Types>"""
RELS = """<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>
</Relationships>"""


def plate_file(objects, plan):
    cfg = plan['settings']
    radius = max(2., cfg['spacing']/2)
    xml = ['<?xml version="1.0" encoding="UTF-8"?>',
           '<model unit="millimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">',
           '<resources>']
    metadata = ['<?xml version="1.0" encoding="UTF-8"?>','<config>']
    build = []
    marker = Manifold.cube([2*radius]*3, center=True).to_mesh()
    for index, body in enumerate(objects,1):
        volumes = [('ModelPart', body['vertices'], body['faces'])]
        for key, kind in [('add','SupportEnforcer'), ('block','SupportBlocker')]:
            for point in plan[key]:
                if np.all(body['lo'] - radius <= point) and np.all(body['hi'] + radius >= point):
                    volumes.append((kind, marker.vert_properties + point, marker.tri_verts))
        xml += [f'<object id="{index}" type="model"><mesh><vertices>']
        metadata += [f'<object id="{index}" instances_count="1">']
        for _, vertices, _ in volumes:
            xml.extend(f'<vertex x="{x:.8f}" y="{y:.8f}" z="{z:.8f}"/>' for x,y,z in vertices)
        xml += ['</vertices><triangles>']
        offset = first = 0
        for kind, vertices, faces in volumes:
            xml.extend(f'<triangle v1="{a}" v2="{b}" v3="{c}"/>' for a,b,c in faces+offset)
            last = first + len(faces) - 1
            metadata += [f'<volume firstid="{first}" lastid="{last}">',
                         f'<metadata type="volume" key="volume_type" value="{kind}"/>', '</volume>']
            offset += len(vertices)
            first = last+1
        metadata += ['</object>']
        xml += ['</triangles></mesh></object>']
        build += [f'<item objectid="{index}" transform="1 0 0 0 1 0 0 0 1 0 0 0"/>']
    xml += ['</resources><build>', *build, '</build></model>']
    metadata += ['</config>']
    with ZipFile('plate.3mf','w',compression=ZIP_DEFLATED,compresslevel=2) as archive:
        archive.writestr('[Content_Types].xml', MIME)
        archive.writestr('_rels/.rels', RELS)
        archive.writestr('3D/3dmodel.model', '\n'.join(xml))
        archive.writestr('Metadata/Slic3r_PE_model.config','\n'.join(metadata))


def profile(plan):
    cfg = plan['settings']
    x, y, z = cfg['bed']
    density, temp, base = MATERIALS[cfg['material']]
    speed = cfg['speed']
    # Whitelist numeric and enumerated settings. Do not load arbitrary machine macros.
    opts = dict(
        printer_technology='FFF', gcode_flavor='marlin2', bed_shape=f'0x0,{x}x0,{x}x{y},0x{y}',
        max_print_height=z, layer_height=cfg['layer'], first_layer_height=cfg['layer'],
        nozzle_diameter=cfg['nozzle'], first_layer_extrusion_width=1.1*cfg['nozzle'], filament_diameter=1.75,
        filament_density=density, filament_type=cfg['material'], filament_cost=cfg['price'],
        temperature=temp, first_layer_temperature=temp, bed_temperature=base, first_layer_bed_temperature=base,
        fill_density=f"{cfg['infill']}%", fill_pattern='rectilinear',
        bottom_solid_layers=3, top_solid_layers=3, perimeters=2, skirts=0,
        perimeter_speed=speed, infill_speed=speed, solid_infill_speed=speed, top_solid_infill_speed=speed,
        external_perimeter_speed=speed*.7, first_layer_speed=min(25,speed), bridge_speed=min(speed,30),
        support_material_speed=speed, max_print_speed=speed, cooling=0,
        support_material=int(cfg['support'] or bool(plan['add'])), support_material_auto=int(cfg['support']),
        support_material_threshold=cfg['angle'], support_material_style='snug',
        support_material_spacing=cfg['spacing'], support_material_contact_distance=cfg['gap'],
        support_material_bottom_contact_distance=cfg['gap'], support_material_pattern='rectilinear',
        dont_support_bridges=0, support_material_synchronize_layers=1,
        binary_gcode=0, use_relative_e_distances=1, retract_lift=0,
        start_gcode='G28', end_gcode='M104 S0\\nM140 S0\\nM84',
        before_layer_gcode='G92 E0', gcode_comments=0)
    Path('fdm.ini').write_text(''.join(f'{key} = {value}\n' for key,value in opts.items()), encoding='ascii')


def run_engine():
    command = [os.environ['CV_PRUSA_SLICER'], '--datadir', str(Path('profiles').resolve()),
               '--load','fdm.ini','--dont-arrange','--no-ensure-on-bed','--export-gcode',
               '--output','print.gcode','plate.3mf']
    pr = subprocess.run(command, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, check=False,
                        encoding='utf8',errors='replace')
    if os.getenv('CV_PRINT_DEBUG'):
        import sys
        print(pr.stdout[-1500:], file=sys.stderr)
    require(not pr.returncode and Path('print.gcode').is_file(),
            'PrusaSlicer 切片失败，请核查喷嘴、层厚、模型贴底及成型范围。')
    require(Path('print.gcode').stat().st_size <= 48*1024**2, '切片文件过大，请减少件数或增大层厚。')


KINDS = {
    'External perimeter':'outer', 'Overhang perimeter':'outer',
    'Perimeter':'inner', 'Gap fill':'inner', 'Internal infill':'fill',
    'Solid infill':'skin', 'Top solid infill':'skin', 'Bridge infill':'skin',
    'Support material':'support', 'Support material interface':'support',
}
MOVE = re.compile(r'([XYZE])(-?[\d.]+)')


def read_paths(settings):
    """Parse the exact exported program. Require our absolute XYZ / relative E profile."""
    layers = []
    stats = {}
    role, relative, absolute = '', False, False
    x = y = None
    extrusion = 0.
    moves = 0
    bx, by, bz = settings['bed']
    with Path('print.gcode').open(encoding='utf8') as stream:
        for line in stream:
            if line.startswith('; generated by PrusaSlicer '):
                stats['engine'] = 'PrusaSlicer ' + line.split()[4]
            elif line.startswith('; estimated printing time (normal mode) = '):
                scales = dict(d=86400,h=3600,m=60,s=1)
                stats['seconds'] = sum(int(n)*scales[unit] for n,unit in re.findall(r'(\d+)([dhms])',line))
            elif line.startswith('; filament used [mm] = '):
                stats['filament'] = float(line.partition('=')[2])
            elif line.startswith(';TYPE:'):
                role = KINDS.get(line[6:].strip())
            elif line.startswith(';Z:'):
                z = float(line[3:].strip())
                require(0 < z <= bz+1e-4 and (not layers or z > layers[-1]['z']), '切片层高异常。')
                layers.append(dict(z=z, paths=[]))
            elif not line.startswith(';'):
                cmd = line.partition(';')[0].strip().split(' ',1)[0]
                if cmd in ('G90','G91'):
                    absolute = cmd=='G90'
                if cmd in ('M82','M83'):
                    relative = cmd=='M83'
                require(cmd not in ('G2','G3','G20'), 'G-code 包含未启用的路径类型或单位。')
                if cmd not in ('G0','G1') or not layers:
                    continue
                parts = {k:float(n) for k,n in MOVE.findall(line.partition(';')[0])}
                if not ('X' in parts or 'Y' in parts):
                    continue
                require(absolute and relative, 'G-code 坐标或挤出模式不匹配。')
                u,v = x,y
                x,y = parts.get('X',x),parts.get('Y',y)
                require(x is not None and y is not None and 0 <= x <= bx and 0 <= y <= by,
                        '打印轨迹超出平台，请增加边缘留量。')
                if u is None or (x==u and y==v):
                    continue
                e = max(0., parts.get('E',0.))
                kind = role if e>0 else 'travel'
                require(kind, '检测到无法分类的挤出轨迹，请检查 PrusaSlicer 版本。')
                paths = layers[-1]['paths']
                if paths and paths[-1][0]==kind:
                    paths[-1][1].extend([x,y])
                else:
                    paths.append([kind,[u,v,x,y]])
                extrusion += e
                moves += 1
                require(moves <= 1_500_000 and len(layers)<=4000, '路径数量过多，请减少打印件数。')
    require(layers and all(layer['paths'] for layer in layers) and extrusion>0 and
            stats.get('engine') and stats.get('seconds',0)>0, '切片缺少有效层或打印统计。')
    require(abs(stats.get('filament',-1)-extrusion)<max(.05, extrusion*.001),
            '耗材回读与实际挤出长度不一致。')
    mass = extrusion * np.pi * (.5*1.75)**2 * MATERIALS[settings['material']][0] / 1000
    stats.update(layers=len(layers), height=layers[-1]['z'], grams=round(float(mass),3),
                 cost=round(float(mass)*settings['price']/1000, 3))
    return dict(stats=stats, layers=layers)


def slice_plate(objects, plan, check):
    plate_file(objects, plan)
    profile(plan)
    run_engine()
    result = read_paths(plan['settings'])
    # Ensure a support-free toolpath is never presented as supporting the workpiece.
    support_layers = sum(any(k == 'support' for k, _ in layer['paths']) for layer in result['layers'])
    result['stats']['supportLayers'] = support_layers
    if not support_layers:
        check['supports'] = []
        if plan['add']:
            check['issues'].append(dict(severity='warning', source='slice', point=plan['add'][0],
                                        message='手动支撑区域未产生支撑路径，请检查接触面。'))
    with Path('print.gcode').open('ab') as stream:
        stream.write(b'\n; CliniVol non-clinical test output only. NOT QUALIFIED FOR MACHINE EXECUTION.\n')
    return result
