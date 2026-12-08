import dicomParser from 'dicom-parser';
import {Decoder} from 'jpeg-lossless-decoder-js';

const MAX_VOXELS = 32 * 1024 * 1024;
const fail = message => { throw new Error(message); };
const numbers = text => text ? text.split('\\').map(Number) : [];
const finite = (value, fallback) => Number.isFinite(value) ? value : fallback;
const positive = (value, fallback) => Number.isFinite(value) && value > 0 ? value : fallback;
const dimensions = (x, y, z) => {
  if (![x, y, z].every(n => Number.isSafeInteger(n) && n > 0) || x * y * z > MAX_VOXELS) fail('影像尺寸无效或超出当前加载上限。');
};

/** Decode the archived bytes, including the JPEG Lossless syntax used by uploaded CTs. */
export function decodeDicom(buffer) {
  let data;
  try { data = dicomParser.parseDicom(new Uint8Array(buffer)); }
  catch { fail('DICOM 文件不完整或无法解析，请检查源文件。'); }
  const x = data.uint16('x00280011'), y = data.uint16('x00280010'), z = Number(data.string('x00280008') || 1);
  dimensions(x, y, z);
  const bits = data.uint16('x00280100'), stored = data.uint16('x00280101'), high = data.uint16('x00280102'), signed = data.uint16('x00280103');
  const photo = data.string('x00280004'), syntax = data.string('x00020010'), pixel = data.elements.x7fe00010;
  if (!pixel || data.uint16('x00280002') !== 1 || !['MONOCHROME1', 'MONOCHROME2'].includes(photo) || ![8, 16].includes(bits) || ![0, 1].includes(signed) || stored < 1 || stored > bits || high !== stored - 1) fail('当前仅支持 8/16 位灰度 DICOM 影像。');
  const slope = finite(data.floatString('x00281053'), 1), intercept = finite(data.floatString('x00281052'), 0);
  const values = new Float32Array(x * y * z), frameSize = x * y;
  const rescale = raw => {
    raw &= 2 ** stored - 1;
    if (signed && raw >= 2 ** (stored - 1)) raw -= 2 ** stored;
    return raw * slope + intercept;
  };
  if (['1.2.840.10008.1.2.4.57', '1.2.840.10008.1.2.4.70'].includes(syntax)) {
    const offsets = pixel.basicOffsetTable?.length ? pixel.basicOffsetTable : dicomParser.createJPEGBasicOffsetTable(data, pixel);
    for (let frame = 0; frame < z; frame++) {
      const bytes = dicomParser.readEncapsulatedImageFrame(data, pixel, frame, offsets);
      const decoder = new Decoder();
      const decoded = decoder.decode(bytes.buffer, bytes.byteOffset, bytes.byteLength, bits / 8);
      if (decoder.frame.dimX !== x || decoder.frame.dimY !== y || decoded.length !== frameSize) fail('DICOM 压缩帧尺寸与文件头不一致。');
      for (let i = 0; i < frameSize; i++) values[frame * frameSize + i] = rescale(decoded[i]);
    }
  } else if (['1.2.840.10008.1.2', '1.2.840.10008.1.2.1', '1.2.840.10008.1.2.2'].includes(syntax)) {
    if (pixel.length < values.length * bits / 8) fail('DICOM 像素数据不完整。');
    for (let i = 0; i < values.length; i++) values[i] = rescale(bits === 8 ? data.byteArray[pixel.dataOffset + i] : data.byteArrayParser.readUint16(data.byteArray, pixel.dataOffset + i * 2));
  } else fail('此 DICOM 压缩编码暂不支持，请提供未压缩或 JPEG 无损灰度影像。');
  const spacing = numbers(data.string('x00280030')), orientation = numbers(data.string('x00200037')), position = numbers(data.string('x00200032'));
  return {x, y, z, values, invert: photo === 'MONOCHROME1', format: 'DICOM', modality: data.string('x00080060') || '',
    spacing: [positive(spacing[1], 1), positive(spacing[0], 1), positive(Math.abs(data.floatString('x00180088')), positive(data.floatString('x00180050'), 1))],
    thickness: data.floatString('x00180050'), orientation, position, studyId: data.string('x0020000d') || '', seriesId: data.string('x0020000e') || '',
    instanceId: data.string('x00080018') || '', description: data.string('x0008103e') || '', studyDate: data.string('x00080020') || '',
    windowCenter: data.floatString('x00281050'), windowWidth: data.floatString('x00281051')};
}

export function decodeNifti(buffer) {
  if (buffer.byteLength < 352) fail('NIfTI 文件头不完整。');
  const view = new DataView(buffer), le = view.getInt32(0, true) === 348;
  if (view.getInt32(0, le) !== 348 || new TextDecoder().decode(new Uint8Array(buffer, 344, 3)) !== 'n+1') fail('不是支持的 NIfTI-1 单文件影像。');
  const x = view.getInt16(42, le), y = view.getInt16(44, le), z = view.getInt16(46, le) || 1;
  dimensions(x, y, z);
  if (view.getInt16(40, le) > 3 && view.getInt16(48, le) > 1) fail('当前不支持多时间点 NIfTI 影像。');
  const type = view.getInt16(70, le), bytes = {2: 1, 4: 2, 8: 4, 16: 4, 512: 2}[type], offset = view.getFloat32(108, le);
  if (!bytes || !Number.isSafeInteger(offset) || offset < 352 || offset + x * y * z * bytes > buffer.byteLength) fail('NIfTI 体素数据不完整或数据类型暂不支持。');
  const rawSlope = view.getFloat32(112, le), slope = rawSlope || 1, intercept = rawSlope ? view.getFloat32(116, le) : 0;
  if (![slope, intercept].every(Number.isFinite)) fail('NIfTI 灰度缩放参数无效。');
  const values = new Float32Array(x * y * z);
  for (let i = 0; i < values.length; i++) {
    const at = offset + i * bytes;
    values[i] = (type === 2 ? view.getUint8(at) : type === 4 ? view.getInt16(at, le) : type === 8 ? view.getInt32(at, le) : type === 16 ? view.getFloat32(at, le) : view.getUint16(at, le)) * slope + intercept;
  }
  return {x, y, z, values, invert: false, format: 'NIfTI', modality: '', spacing: [1, 2, 3].map(i => positive(Math.abs(view.getFloat32(76 + i * 4, le)), 1)), orientation: [], position: []};
}

/** Combine only geometrically compatible, contiguous single-frame instances from one series. */
export function combineDicomInstances(instances) {
  if (instances.length === 1) return instances[0];
  const first = instances[0], o = first.orientation;
  if (o.length !== 6 || first.position.length !== 3) fail('该序列缺少空间定位信息，请分别查看源切片。');
  const normal = [o[1] * o[5] - o[2] * o[4], o[2] * o[3] - o[0] * o[5], o[0] * o[4] - o[1] * o[3]];
  if (Math.abs(Math.hypot(...normal) - 1) > .001) fail('序列方向信息无效，请分别查看源切片。');
  const dot = p => p.reduce((v, n, i) => v + n * normal[i], 0);
  if (instances.some(v => v.z !== 1 || v.x !== first.x || v.y !== first.y || v.seriesId !== first.seriesId || v.studyId !== first.studyId || v.orientation.length !== 6 || v.orientation.some((n, i) => Math.abs(n - o[i]) > .001) || v.position.length !== 3 || v.spacing.slice(0, 2).some((n, i) => Math.abs(n - first.spacing[i]) > .001))) fail('序列几何信息不一致，请分别查看源切片。');
  const sorted = [...instances].sort((a, b) => dot(a.position) - dot(b.position)), gaps = sorted.slice(1).map((v, i) => dot(v.position) - dot(sorted[i].position));
  const step = gaps[0];
  if (!(step > .001) || gaps.some(g => Math.abs(g - step) > Math.max(.01, step * .05))) fail('序列存在重复切片或层间缺失，请补充连续完整的 DICOM 序列。');
  if (sorted.some(v => v.position.some((n, i) => Math.abs(n - sorted[0].position[i] - (dot(v.position) - dot(sorted[0].position)) * normal[i]) > .01))) fail('序列包含倾斜层间位移，请分别查看源切片。');
  dimensions(first.x, first.y, instances.length);
  const values = new Float32Array(first.x * first.y * instances.length);
  sorted.forEach((v, i) => values.set(v.values, i * first.x * first.y));
  return {...first, z: instances.length, values, position: sorted[0].position, spacing: [first.spacing[0], first.spacing[1], step]};
}

export function displayWindow(volume) {
  if (Number.isFinite(volume.windowCenter) && volume.windowWidth >= 1) return [volume.windowCenter, volume.windowWidth];
  let min = Infinity, max = -Infinity;
  for (const value of volume.values) if (Number.isFinite(value)) { min = Math.min(min, value); max = Math.max(max, value); }
  return Number.isFinite(min) ? [(min + max) / 2, Math.max(1, max - min)] : [0, 1];
}

/** Native voxel-axis slices; callers must not invent patient orientation labels. */
export function slicePixels(volume, axis, index, center, width) {
  const {x, y, z, values} = volume, w = axis === 2 ? y : x, h = axis === 0 ? y : z, count = [z, y, x][axis];
  if (![0, 1, 2].includes(axis) || !Number.isInteger(index) || index < 0 || index >= count) fail('切片位置无效。');
  const pixels = new Uint8ClampedArray(w * h * 4);
  for (let row = 0; row < h; row++) for (let col = 0; col < w; col++) {
    const at = axis === 0 ? index * x * y + row * x + col : axis === 1 ? row * x * y + index * x + col : row * x * y + col * x + index;
    const n = values[at], gray = Number.isFinite(n) ? Math.max(0, Math.min(255, Math.round((n - center + width / 2) / Math.max(1, width) * 255))) : 0;
    const color = volume.invert ? 255 - gray : gray;
    pixels.set([color, color, color, 255], (row * w + col) * 4);
  }
  return {width: w, height: h, pixels};
}
