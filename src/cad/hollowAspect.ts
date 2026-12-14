import {parseGeometryPoints, type GeometryValues} from './medicalGeometry'

const minSize = 0.001
const maxSize = 10000
const roundSize = (n: number) => Math.round(n * 1000) / 1000
const positive = (n: number) => Number.isFinite(n) && n > 0

function maskAspect(pattern: string, original: number): number {
  const [, w, h, bits] = pattern.split(':')
  const width = Number(w), height = Number(h)
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 ||
    width > 64 || height > 64 || bits?.length !== width * height || /[^01]/.test(bits)) return 1

  let left = width, top = height, right = -1, bottom = -1
  for (let i = 0; i < bits.length; i++) {
    if (bits[i] !== '1') continue
    const x = i % width, y = Math.floor(i / width)
    left = Math.min(left, x)
    right = Math.max(right, x)
    top = Math.min(top, y)
    bottom = Math.max(bottom, y)
  }
  if (right < 0) return 1
  // Uploaded bitmaps are sampled onto a square grid. Ignore empty margins.
  const ratio = (right - left + 1) / (bottom - top + 1) * (positive(original) ? original : 1)
  return positive(ratio) ? ratio : 1
}

export function hollowPatternAspect(values: GeometryValues): number {
  const raw = String(values.pattern || '').trim()
  if (raw.startsWith('mask:')) return maskAspect(raw, Number(values._patternAspect))
  try {
    const points = parseGeometryPoints(raw)
    if (points.length < 3) return 1
    const xs = points.map(p => p[0]), ys = points.map(p => p[1])
    const ratio = (Math.max(...xs) - Math.min(...xs)) / (Math.max(...ys) - Math.min(...ys))
    return positive(ratio) ? ratio : 1
  } catch {
    // A partially typed custom outline is validated by the geometry tool on preview.
    return 1
  }
}

export function hollowAspect(values: GeometryValues): number {
  const width = Number(values.width), length = Number(values.length)
  return width >= minSize && width <= maxSize && length >= minSize && length <= maxSize
    ? width / length : hollowPatternAspect(values)
}

export function hollowSizeChange(key: 'width' | 'length', value: number | '', ratio: number | null): GeometryValues {
  if (value === '' || !Number.isFinite(value)) return {[key]: ''}
  const size = Math.max(minSize, Math.min(maxSize, value))
  if (ratio === null || !positive(ratio)) return {[key]: roundSize(size)}

  const paired = key === 'width' ? 'length' : 'width'
  // Intersect both dimensions' allowed ranges before rounding either value.
  const factor = Math.max(minSize / maxSize, Math.min(maxSize / minSize, key === 'width' ? ratio : 1 / ratio))
  const bounded = Math.max(minSize * factor, Math.min(maxSize * factor, size))
  return {[key]: roundSize(bounded), [paired]: roundSize(bounded / factor)}
}
