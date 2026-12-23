"""Interactive editing on the persisted ZYX grid, in source index coordinates."""
import numpy as np
from scipy import ndimage as ndi
from skimage.draw import polygon, line


def plane_selection(shape, step, marks, interpolate):
    # Rows and columns are [Y,X], [Z,X], [Z,Y] for the three input planes.
    selected = np.zeros(shape, dtype=bool)
    axis = marks[0]['axis']
    planes = np.moveaxis(selected, axis, 0)
    keys = set()
    for stroke in marks:
        index = min(len(planes)-1, int(stroke['slice'] / step + .5))
        keys.add(index)
        plane = planes[index]
        xy = np.asarray(stroke['points'], dtype=float) / step
        yy, xx = polygon(xy[:, 1], xy[:, 0], shape=plane.shape)
        plane[yy, xx] = not stroke['remove']
    if interpolate:
        def field(s):
            return ndi.distance_transform_edt(s) - ndi.distance_transform_edt(~s)
        ordered = sorted(keys)
        for start, end in zip(ordered, ordered[1:]):
            if start+1 == end:
                continue
            before, after = field(planes[start]), field(planes[end])
            for k in range(start+1, end):
                planes[k] = ((end-k) * before + (k-start) * after) > 0
    return selected


def projected_selection(mask, step, marks, series):
    # Convert index centres to LPS, then to the normalized clip space captured
    # for each completed stroke. This supports perspective and orthographic cameras.
    lps = np.diag([-1., -1., 1., 1.]) @ np.asarray(series['affine']) @ np.diag([step, step, step, 1.])
    area = np.zeros_like(mask)
    for mark in marks:
        xy = np.asarray(mark['points'], dtype=float)
        pixels = np.zeros((1024, 1024), dtype=bool)
        pixels[polygon(xy[:, 1], xy[:, 0], shape=pixels.shape)] = True
        clip = np.array(mark['projection']).reshape((4, 4), order='F') @ lps
        for z, plane in enumerate(mask):
            y, x = np.nonzero(plane)
            if not x.size:
                continue
            points = clip @ np.stack((x, y, np.full_like(x, z), np.ones_like(x)))
            w = points[3]
            valid = (w > 1e-10) & (np.abs(points[:3]) <= w).all(axis=0)
            uv = np.rint((points[:2, valid] / w[valid] * [[1], [-1]] + 1) * 511.5).astype(int)
            area[z, y[valid], x[valid]] |= pixels[uv[1], uv[0]]
    return area


def seed_partition(mask, step, spacing, operation):
    from skimage.segmentation import watershed
    markers = np.zeros_like(mask, dtype=np.uint8)
    for mark in operation['marks']:
        planes = np.moveaxis(markers, mark['axis'], 0)
        index = min(len(planes)-1, int(mark['slice']/step + .5))
        plane = planes[index]
        brush = np.zeros(plane.shape, dtype=bool)
        xy = np.minimum(np.floor(np.asarray(mark['points'])/step+.5).astype(int),
                        np.array(plane.shape[::-1])-1)
        brush[xy[:, 1], xy[:, 0]] = True
        for (a, b), (c, d) in zip(xy, xy[1:]):
            brush[line(b, a, d, c)] = True
        plane[ndi.distance_transform_edt(~brush) <= mark['diameter'] / (2*step)] = 2 if mark['remove'] else 1
    markers[~mask] = 0
    if not (markers == 1).any() or not (markers == 2).any():
        raise ValueError('请在蒙版内部标记两个不同区域，避免笔迹完全重叠。')
    sampling = np.asarray(spacing[::-1])*step
    relief = ndi.distance_transform_edt(mask, sampling=sampling)
    # The slider shifts the watershed from shape-driven to seed-distance-driven.
    influence = operation['influence']
    near_a = ndi.distance_transform_edt(markers != 1, sampling=sampling)
    near_b = ndi.distance_transform_edt(markers != 2, sampling=sampling)
    height = (1-influence) * -relief + influence * np.minimum(near_a, near_b)
    part = watershed(height, markers, mask=mask)
    # Components disconnected from both seeds still belong to exactly one result.
    return (part == 1) | ((part == 0) & mask & (near_a <= near_b))


def edit_selection(sampled, mask, step, op, series):
    if op['tool'] == 'eraseSphere':
        return mask & ~projected_selection(mask, step, op['marks'], series)
    area = plane_selection(mask.shape, step, op['marks'], op['interpolate'])
    if op['tool'] == 'isolate':
        return mask & area
    if op.get('threshold'):
        low, high = op['threshold']
        return (mask & ~area) | (area & np.isfinite(sampled) & (sampled >= low) & (sampled <= high))
    return mask | (area & np.isfinite(sampled)) if op['paint'] else mask & ~area



def exclude_disconnected_slab(sampled, mask):
    """CT preset only. Reject isolated, broad thin slabs along the back edge.
    Ambiguous or attached regions stay in the selection for manual review.
    """
    labels, count = ndi.label(np.isfinite(sampled) & (sampled > -350))
    if count < 2:
        return mask
    sizes = np.bincount(labels.ravel())
    body = 1 + int(sizes[1:].argmax())
    depth, height, width = mask.shape
    reject = np.zeros(count+1, dtype=bool)
    for label, (z, y, x) in enumerate(ndi.find_objects(labels), 1):
        if label == body or y.start < .72*height or y.stop-y.start > .08*height:
            continue
        if z.stop-z.start >= .8*depth and x.stop-x.start >= .6*width:
            reject[label] = True
    return mask & ~reject[labels]


def _cradle_band(wall, span):
    """Find two slender arms curving into a common base. Try all in-plane orientations."""
    for turn in range(4):
        view = np.rot90(wall, turn)
        (rows, cols), = ndi.find_objects(view, max_label=1)
        arc = view[rows, cols]
        h, w = arc.shape
        if w < max(span, .4*view.shape[1]) or not .2*w <= h <= 1.5*w or arc.mean() > .14:
            continue
        # A closed ring, broad sheet or straight pair of rails is not a cradle.
        left = arc.argmax(axis=1)
        right = w - arc[:, ::-1].argmax(axis=1)
        width = (right - left) / w
        mid = (left + right) / (2*w)
        arms = slice(h//8, h//2)
        bend = width[int(.82*h):int(.94*h)]
        if (np.median(width[arms]) < .78 or not .25 < np.median(bend) < .8
                or np.mean(np.abs(mid[arms] - .5) < .12) < .9
                or arc[:int(.6*h), w//3:2*w//3].any()
                or not arc[int(.85*h):, w//3:2*w//3].any()):
            continue
        # Close across the open end just to identify the inside. Only the
        # outside can include clips/feet that do not persist throughout Z.
        roof = int(np.argmax(width[:h//2] >= .78))
        closed = view.copy()
        closed[rows.start+roof, cols.start+left[roof]:cols.start+right[roof]] = True
        cavity = np.rot90(ndi.binary_fill_holes(closed), -turn) & ~wall
        if cavity.sum() < .4*h*w:
            continue
        return (ndi.distance_transform_edt(~wall) <= .025*w) & ~cavity, w
    return None


def _find_cradle(volume):
    # Work on full-resolution planes: a narrow support can disappear at the
    # surface sampling stride. Keep only two count images, even for a memmap.
    depth, height, width = volume.shape
    if depth < 8 or min(height, width) < 48:
        return None
    stride = (depth+63)//64
    planes = volume[::stride]
    solid = np.zeros((height, width), dtype=np.uint8)
    dense = np.zeros_like(solid)
    for plane in planes:
        solid += plane > -350
        dense += plane > 100
    span = max(32, .4*min(height, width))
    # A soft-tissue contact can merge the patient and frame on the first
    # projection. Require the same open, persistent geometry on the denser one.
    for projection in (solid, dense):
        labels, _ = ndi.label(projection >= .35*len(planes), np.ones((3, 3)))
        for label, (y, x) in enumerate(ndi.find_objects(labels), 1):
            if max(x.stop-x.start, y.stop-y.start) < span:
                continue
            wall = labels == label
            if np.count_nonzero(wall & (dense >= .55*len(planes))) < span:
                continue
            result = _cradle_band(wall, span)
            if result:
                band, size = result
                return wall, band, size
    return None


def exclude_scan_support(volume, mask, step=1):
    """Filter a CT mask on volume[::step, ::step, ::step] using source ZYX HU.

    The original grid and mask remain untouched. Keep the disconnected flat
    table rule independent of the curved support and of any user size filter.
    """
    selected = exclude_disconnected_slab(volume[::step, ::step, ::step], mask)
    cradle = _find_cradle(volume)
    if cradle is None:
        return selected
    wall, band, span = cradle
    result = selected.copy()
    for out, plane in zip(result, volume[::step]):
        # Only remove material attached to a substantial length of the wall
        # on this slice, never the entire projected column or a patient label.
        labels, count = ndi.label(band & (plane > -600), np.ones((3, 3)))
        reject = np.zeros(count+1, dtype=bool)
        for label, box in enumerate(ndi.find_objects(labels * wall, max_label=count), 1):
            if box and max(axis.stop-axis.start for axis in box) >= .1*span:
                reject[label] = True
        removed = reject[labels]
        # Local classifiers can select partial-volume air immediately outside
        # a clip. Cover half a working cell on the native grid, confined to
        # exterior air. Never widen the filter towards tissue in the cavity.
        if np.any(out & (plane[::step, ::step] <= -600)):
            halo = ndi.binary_dilation(removed, np.ones((3, 3)), iterations=(step+1)//2)
            removed |= band & (plane <= -600) & halo
        out[removed[::step, ::step]] = False
    return result
