import test from 'node:test'
import assert from 'node:assert/strict'
import { historicalResultLabel, submissionLabel } from '../src/review/submissionDisplay.ts'

test('history formats task submission numbers without guessing legacy identifiers', () => {
  assert.equal(submissionLabel('V01'), '第 1 次提交')
  assert.equal(submissionLabel('V12'), '第 12 次提交')
  assert.equal(submissionLabel('V101'), '第 101 次提交')
  assert.equal(submissionLabel('legacy-01'), 'legacy-01')
})

test('a historical label follows the displayed submission, independent of panel state', () => {
  const current = { id: 'current', version: 'V03' }
  const old = { id: 'old', version: 'V01' }
  assert.equal(historicalResultLabel(undefined, current), undefined)
  assert.equal(historicalResultLabel({ ...current }, current), undefined)
  assert.equal(historicalResultLabel(old, current), '历史成果 · V01')
  assert.equal(historicalResultLabel({ ...old, id: current.id }, current), '历史成果 · V01')
  assert.equal(historicalResultLabel(old, null), undefined)
})
