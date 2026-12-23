// Independent verifier for FDM test exports. Does not import the slicing worker or its parser.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'

const number = /([XYZEF])([-+]?(?:\d+(?:\.\d*)?|\.\d+))/g
const round = (n) => Math.round(n * 1000) / 1000
export function lineDistance([x, y], [a, b], [u, v]) {
  const dx = a - x,
    dy = b - y
  const t = Math.max(0, Math.min(1, ((u - x) * dx + (v - y) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(x + t * dx - u, y + t * dy - v)
}

// Flat-hole tests inspect all deposited segments, not just their endpoints. A diagonal
// full-density raster can cross an opening even when both endpoints are on the wall.
export function inspectGcode(bytes, plan, holeRadius, stats) {
  const probeHoles = plan.instances.every((i) => i.rotation[0] === 0 && i.rotation[1] === 0)
  const centers = probeHoles ? plan.instances.map((i) => i.position) : []
  const bed = plan.settings.bed
  let x = 0,
    y = 0,
    z = 0,
    e = 0,
    absolute = true,
    relativeE = false,
    type = 'unspecified'
  let knownXY = false
  let extruded = 0,
    printing = 0,
    travelling = 0,
    minRadius = Infinity,
    needed = 0
  const perType = {},
    layers = []
  let current
  for (const raw of bytes.toString('utf8').split(/\r?\n/)) {
    const line = raw.trim()
    if (line === ';LAYER_CHANGE') {
      current = { z: null, segments: 0, angle: centers.map(() => 0) }
      layers.push(current)
      continue
    }
    if (line.startsWith(';TYPE:')) type = line.substring(6).trim()
    if (current && line.startsWith(';Z:')) current.z = Number(line.slice(3))
    const instruction = line.split(';', 1)[0].trim()
    if (!instruction) continue
    const cmd = instruction.split(/\s+/, 1)[0]
    if (cmd === 'G90') {
      absolute = true
      continue
    }
    if (cmd === 'G91') {
      absolute = false
      continue
    }
    if (cmd === 'M82') {
      relativeE = false
      continue
    }
    if (cmd === 'M83') {
      relativeE = true
      continue
    }
    if (cmd === 'G20' || cmd === 'G2' || cmd === 'G3') throw Error('Unsupported G-code mode: ' + cmd)
    if (!['G0', 'G1', 'G92'].includes(cmd)) continue
    const a = Object.fromEntries([...instruction.matchAll(number)].map((m) => [m[1], Number(m[2])]))
    if (cmd === 'G92') {
      x = a.X ?? x
      y = a.Y ?? y
      z = a.Z ?? z
      e = a.E ?? e
      continue
    }
    const coord = (d, v) => (d == null ? v : absolute ? d : v + d)
    const nx = coord(a.X, x),
      ny = coord(a.Y, y),
      nz = coord(a.Z, z)
    const de = a.E === undefined ? 0 : relativeE ? a.E : a.E - e
    const d = knownXY ? Math.hypot(nx - x, ny - y) : 0
    if (a.X !== undefined && a.Y !== undefined) knownXY = true
    if (!current) {
      x = nx
      y = ny
      z = nz
      e += de
      continue
    }
    if (de > 0 && d > 0) {
      assert(
        [x, y, z, nx, ny, nz].every((v, i) => Number.isFinite(v) && v >= -0.01 && v <= bed[i % 3] + 0.01),
        '出料路径超出平台',
      )
      assert(current.z !== null && Math.abs(current.z - nz) < 0.01, '出料路径与层高度不符')
      printing += d
      current.segments++
      perType[type] = (perType[type] || 0) + d
      // A configured retraction may be followed by a matching restart.
      extruded += Math.max(0, de - needed)
      centers.forEach((position, i) => {
        const r = lineDistance([x, y], [nx, ny], position)
        minRadius = Math.min(minRadius, r)
        if (/external perimeter/i.test(type) && r < holeRadius + 3) {
          const dx = x - position[0],
            dy = y - position[1],
            du = nx - position[0],
            dv = ny - position[1]
          current.angle[i] += Math.atan2(dx * dv - dy * du, dx * du + dy * dv)
        }
      })
    } else travelling += d
    needed = Math.max(0, needed - de)
    x = nx
    y = ny
    z = nz
    e += de
  }
  assert(layers.length > 1 && printing > 0 && travelling > 0 && extruded > 0)
  const missing = layers.filter((l, i) => !l.segments || !(l.z > (layers[i - 1]?.z ?? 0)))
  assert.equal(missing.length, 0, '切片有空层或非递增层高')
  if (probeHoles) {
    assert(minRadius > holeRadius - 0.05, '出料路径侵入中心孔 r=' + minRadius)
    for (const [index, l] of layers.entries())
      assert(
        l.angle.every((n) => Math.abs(n) > 1.9 * Math.PI),
        '第 ' + (index + 1) + ' 层未找到全部打印实例的孔边路径',
      )
  }
  if (stats) {
    assert.equal(layers.length, stats.layers)
    assert(
      Math.abs(extruded - stats.filament) / stats.filament < 0.01,
      '耗材复算不符 ' + extruded + ' / ' + stats.filament,
    )
  }
  return {
    sha256: createHash('sha256').update(bytes).digest('hex'),
    bytes: bytes.length,
    layers: layers.length,
    firstZ: layers[0].z,
    lastZ: layers.at(-1).z,
    filamentMm: round(extruded),
    printingMm: round(printing),
    travelMm: round(travelling),
    typesMm: Object.fromEntries(Object.entries(perType).map(([k, v]) => [k, round(v)])),
    ...(probeHoles
      ? {
          verifiedHoleLayers: layers.length * centers.length,
          minPrintedRadiusMm: round(minRadius),
          minWallDegrees: round(
            Math.min(...layers.flatMap((l) => l.angle.map((v) => (Math.abs(v) * 180) / Math.PI))),
          ),
        }
      : {}),
  }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { plan, holeRadius, stats, verification } = JSON.parse(readFileSync(process.argv[3], 'utf8'))
  const out = inspectGcode(readFileSync(process.argv[2]), plan, holeRadius, stats)
  assert.deepEqual(out, verification)
  console.log(JSON.stringify(out, null, 2))
}
