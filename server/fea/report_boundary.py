"""Two orthographic views of the actual support and load faces used in the solve."""
import numpy as np
from PIL import Image
from reportlab.lib.utils import ImageReader

from geometry import area_vectors, require


def _unit(vector):
    return vector / np.linalg.norm(vector)


def _project(nodes, eye, width, height):
    up = [0, 0, 1] if abs(eye[2]) < .99 else [0, 1, 0]
    right = _unit(np.cross(up, eye))
    # Fit elongated components along the page without distorting their proportions.
    plane = np.column_stack((right, np.cross(eye, right)))
    xy = nodes @ plane
    values, vectors = np.linalg.eigh(xy.T @ xy)
    if values[1] > 2 * values[0]:
        axis = plane @ vectors[:, 1]
        axis *= 1 if axis @ right >= 0 else -1
        tilt = .14 if eye[0] >= 0 else -.14
        right = _unit(axis + tilt * np.cross(eye, axis))
    down = np.cross(right, eye)
    points = nodes @ np.column_stack((right, down, eye))
    points[:, :2] -= (points[:, :2].min(0) + points[:, :2].max(0)) / 2
    points *= .9 * min([width, height] / np.maximum(np.ptp(points[:, :2], axis=0), 1e-12))
    points[:, :2] += [width / 2, height / 2]
    return points, _unit(.65 * eye - .65 * down - .35 * right)


def _view(nodes, faces, normals, selected, color, eye):
    # Supersample the silhouette and depth-test each pixel, including concave surfaces.
    w, h = 1500, 780
    points, light = _project(nodes, eye, w, h)
    shade = .76 + .24 * (normals @ light)
    ink = (shade[:, None] * [199, 214, 225]).round().astype('uint8')
    ink[selected] = color
    rgb = np.full((h, w, 3), 255, dtype='uint8')
    depth = np.full((h, w), -np.inf)
    for i in np.flatnonzero(normals @ eye > 1e-10):
        tri = points[faces[i]]
        x0, y0 = np.ceil(tri[:, :2].min(0)).astype(int)
        x1, y1 = np.floor(tri[:, :2].max(0)).astype(int) + 1
        if x0 >= x1 or y0 >= y1:
            continue
        y, x = np.ogrid[y0:y1, x0:x1]
        (ax, ay, az), (bx, by, bz), (cx, cy, cz) = tri
        den = (by-cy)*(ax-cx) + (cx-bx)*(ay-cy)
        if abs(den) < 1e-12:
            continue
        a = ((by-cy)*(x-cx) + (cx-bx)*(y-cy)) / den
        b = ((cy-ay)*(x-cx) + (ax-cx)*(y-cy)) / den
        z = a*az + b*bz + (1-a-b)*cz
        region = depth[y0:y1, x0:x1]
        visible = (a >= -1e-9) & (b >= -1e-9) & (a+b <= 1+1e-9) & (z > region)
        region[visible] = z[visible]
        rgb[y0:y1, x0:x1][visible] = ink[i]
    return rgb


def boundary_image(mesh, config):
    nodes = np.asarray(mesh['nodes'], dtype=float).reshape(-1, 3)
    nodes = nodes - nodes.mean(0)
    faces = np.asarray(mesh['surface'], dtype=int).reshape(-1, 3)
    parents = np.asarray(mesh['faceMap'], dtype=int)
    area = area_vectors(nodes, faces)
    size = np.linalg.norm(area, axis=1)
    normals = area / size[:, None]
    panels = []
    for key, color in [('supports', (22, 100, 192)), ('loads', (216, 88, 41))]:
        selected = np.isin(parents, [f for item in config[key] for f in item['faces']])
        require(selected.any(), '无法定位网格上的固定面或受力面。')
        # Look obliquely toward this patch. For opposing patches use the largest face.
        direction = area[selected].sum(0)
        if np.linalg.norm(direction) < .2 * size[selected].sum():
            direction = normals[np.argmax(size * selected)]
        normal = _unit(direction)
        ref = np.array([.45, -.78, .85])
        tangent = ref - normal * (ref @ normal)
        if np.linalg.norm(tangent) < .1:
            tangent = np.cross(normal, [0, 0, 1])
        eye = _unit(normal + _unit(tangent))
        pixels = _view(nodes, faces, normals, selected, color, eye)
        # A recessed patch can be hidden from the oblique view. Try its normal
        # without ever painting through nearer surfaces.
        if not np.any(np.all(pixels == np.uint8(color), axis=2)):
            pixels = _view(nodes, faces, normals, selected, color, normal)
        panels.append(pixels)
    return ImageReader(Image.fromarray(np.hstack(panels)).resize((1500, 390), Image.Resampling.LANCZOS))
