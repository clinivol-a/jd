import assert from 'node:assert/strict'
import {test} from 'node:test'
import {loadTsModule} from './helpers/loadTsModule.mjs'

const {hollowAspect, hollowPatternAspect, hollowSizeChange} = await loadTsModule('src/cad/hollowAspect.ts')
const {medicalPatternPresets} = await loadTsModule('src/cad/medicalPatterns.ts')
const custom = {pattern: '-5,4,0; 7,4,0; 7,7,0; -5,7,0'}

test('locking prefers current sizes, falling back to the original XY bounds', () => {
  assert.equal(hollowAspect({...custom, width: '12', length: 8}), 1.5)
  assert.equal(hollowPatternAspect({...custom, width: 12, length: 8, _patternAspect: 2}), 4)
  for (const width of ['', 0, -1, 10001, Infinity, NaN]) {
    assert.equal(hollowAspect({...custom, width, length: 8}), 4)
  }
  assert.equal(hollowAspect({}), 1)
  assert.equal(hollowAspect({pattern: '0,0,0; 2,0,0; 3,0,0'}), 1)
  assert.equal(hollowAspect({pattern: '1,2,'}), 1)
})

test('non-square presets use their sampled contours', () => {
  const ratios = {rectangle: 1, circle: 1, star: 1.051462224, heart: 1.106872467}
  for (const preset of medicalPatternPresets) {
    assert.ok(Math.abs(hollowPatternAspect(preset) - ratios[preset.id]) < 1e-8, preset.id)
  }
})

test('mask aspect restores the bitmap ratio and excludes empty borders', () => {
  const pattern = 'mask:4:4:0000011001000100'
  assert.equal(hollowPatternAspect({pattern, _patternAspect: 3}), 2)
  assert.equal(hollowPatternAspect({pattern}), 2 / 3)
  assert.equal(hollowPatternAspect({pattern: 'mask:2:2:0010', _patternAspect: 0.5}), 0.5)
  for (const invalid of ['mask:2:2:0000', 'mask:2:2:10', 'mask:2:2:100?']) {
    assert.equal(hollowPatternAspect({pattern: invalid, _patternAspect: 3}), 1)
  }
})

test('changes propagate in either direction only with a valid lock and value', () => {
  assert.deepEqual(hollowSizeChange('width', 10, 3), {width: 10, length: 3.333})
  assert.deepEqual(hollowSizeChange('length', 9, 1.23456), {width: 11.111, length: 9})
  assert.deepEqual(hollowSizeChange('width', '', 2), {width: ''})
  assert.deepEqual(hollowSizeChange('length', 8, null), {length: 8})
})

test('limits apply to both dimensions while preserving the ratio', () => {
  assert.deepEqual(hollowSizeChange('length', 9000, 2), {width: 10000, length: 5000})
  assert.deepEqual(hollowSizeChange('width', 9000, 0.25), {width: 2500, length: 10000})
  assert.deepEqual(hollowSizeChange('width', 0.001, 3), {width: 0.003, length: 0.001})
  assert.deepEqual(hollowSizeChange('length', 0, 0.5), {width: 0.001, length: 0.002})
})
