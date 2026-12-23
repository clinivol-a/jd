"""Close sub-resolution gaps on an isotropic grid; input and output are binary STL in mm."""
import sys
import struct
import math
import numpy as np
from scipy import ndimage
from skimage.measure import marching_cubes

MAX_CELLS = 8_000_000
MAX_FACES = 300_000
TARGET_FACES = 260_000
OFFSET = np.array([.47311, .51813, .50173])


class RetryWrap(ValueError):
    """Only sampling failures can be retried at a coarser resolution."""
    def __init__(self, message, factor=1.02):
        super().__init__(message)
        self.factor = factor


def automatic_detail(triangles, detail, gap):
    # The sum of projected areas estimates how many grid edges the surface
    # crosses. A closed triangulation has roughly two faces per crossing.
    a, b, c = triangles.transpose(1, 0, 2)
    projected = np.abs(np.cross(b - a, c - a)).sum()
    span = np.ptp(triangles, axis=(0, 1))
    # Bound both dimensions and padding before allocating a grid. Search
    # hundredths of a millimetre so the value displayed in the UI is exact.
    lo = math.ceil(max(detail, 2 * math.sqrt(projected / TARGET_FACES)) * 100)
    hi = 10001
    while lo < hi:
        mid = (lo + hi) // 2
        padding = math.ceil(gap / (mid / 100)) + 3
        shape = np.ceil(span / (mid / 200) + 2 * padding + OFFSET + 1)
        if shape.prod() > MAX_CELLS:
            lo = mid + 1
        else:
            hi = mid
    return lo / 100


def rasterise(triangles, shape):
    # Scan along Z. Integer grid samples use a half-open edge convention to
    # avoid double crossings on the shared diagonal of adjacent triangles.
    edges = np.zeros(shape, np.bool_)
    for triangle in triangles:
        a, b, c = triangle
        u, v = b - a, c - a
        area = u[0]*v[1] - u[1]*v[0]
        if abs(area) < 1.e-10:
            continue
        x0, y0 = np.ceil(triangle[:, :2].min(axis=0)).astype(int)
        x1, y1 = np.floor(triangle[:, :2].max(axis=0)).astype(int)
        if x0 > x1 or y0 > y1:
            continue
        x, y = np.ogrid[x0:x1+1, y0:y1+1]
        s = ((x-a[0])*v[1] - (y-a[1])*v[0]) / area
        t = ((y-a[1])*u[0] - (x-a[0])*u[1]) / area
        ix, iy = np.nonzero((s >= 0) & (t >= 0) & (s + t < 1))
        z = np.ceil(a[2] + s[ix, iy]*u[2] + t[ix, iy]*v[2]).astype(int)
        edges[ix+x0, iy+y0, z] ^= True
    # Cumulative parity built with integer addition (not a float winding number).
    solid = (np.cumsum(edges, axis=2, dtype=np.uint16) & 1).astype(bool)
    if solid[:, :, -1].any():
        raise RetryWrap('网格存在无法闭合的射线交点，请调整最小细节。')
    return solid


def wrap_grid(triangles, detail, gap, protect):
    # Offset by sub-voxel fractions so rays do not land exactly on STL edges.
    step = detail / 2
    radius = gap / (2*step)
    padding = np.ceil(radius) + 3
    origin = triangles.min(axis=(0, 1)) - step * (padding + OFFSET)
    grid = (triangles - origin) / step
    shape = np.ceil(grid.max(axis=(0, 1)) + padding + 1)
    if shape.prod() > MAX_CELLS:
        raise RetryWrap('包裹网格过密，请增大最小细节或减小间隙闭合距离。')
    solid = rasterise(grid, shape.astype(int))
    if not solid.any():
        raise ValueError('当前分辨率下模型为空，请减小最小细节。')
    # A closing fills narrow gaps. With thin-wall protection original occupied
    # cells are retained, otherwise an opening removes sub-detail projections.
    if radius >= 1:  # A smaller radius cannot reach a neighbouring cell.
        solid = ndimage.distance_transform_edt(~solid) <= radius
        solid = ndimage.distance_transform_edt(solid) > radius
    if not protect:
        solid = ndimage.binary_opening(solid)
    if not solid.any():
        raise ValueError('薄壁已被移除，请开启保护薄壁或减小最小细节。')
    vertices, faces, _, _ = marching_cubes(solid, 0.5, gradient_direction='ascent', allow_degenerate=False)
    if len(faces) > MAX_FACES:
        raise RetryWrap('包裹结果超过 30 万面，请增大最小细节。', math.sqrt(len(faces) / TARGET_FACES))
    result = bytearray(84 + len(faces)*50)
    struct.pack_into('<I', result, 80, len(faces))
    np.ndarray((len(faces), 3, 3), '<f4', result, 96, (50, 12, 4))[:] = vertices[faces]*step + origin
    return result


def wrap():
    detail, gap, protect = map(float, sys.argv[1:4])
    auto = sys.argv[4:] == ['auto']
    data = sys.stdin.buffer.read()
    count = struct.unpack_from('<I', data, 80)[0]
    if not 0 < count <= MAX_FACES or len(data) != 84 + count*50:
        raise ValueError('包裹需要二进制 STL 模型。')
    triangles = np.ndarray((count, 3, 3), '<f4', data, 96, (50, 12, 4)).astype(float)
    if not np.isfinite(triangles).all():
        raise ValueError('包裹网格包含无效坐标。')
    if auto:
        detail = automatic_detail(triangles, detail, gap)
    for attempt in range(4):
        if detail > 100:
            raise ValueError('自动包裹超出可用精度范围，请缩小模型范围。')
        try:
            result = wrap_grid(triangles, detail, gap, protect)
            break
        except RetryWrap as error:
            if not auto or attempt == 3:
                raise
            detail = math.ceil(detail * error.factor * 100) / 100
    if auto:
        # This internal STL header is consumed before Manifold re-encodes it.
        struct.pack_into('<8sd', result, 0, b'CV-WRAP1', detail)
    sys.stdout.buffer.write(result)


if __name__ == '__main__':
    try:
        wrap()
    except ValueError as error:
        sys.exit(str(error))
