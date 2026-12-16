import test from 'node:test'
import assert from 'node:assert/strict'
import { accountStorage } from '../src/auth/workspaceStorage.ts'
import { cacheLinkedDesigner, linkedCatalogKey, linkedDesignerCache } from '../src/business/linkedCatalog.ts'

function storageWithLimit(limit) {
  const data = new Map()
  return {
    getItem: key => data.get(key) ?? null,
    setItem(key, value) {
      if (value.length > limit) throw new DOMException('full', 'QuotaExceededError')
      data.set(key, value)
    },
  }
}

const live = {
  catalogMode: 'linked-only',
  tasks: [{ id: 'fea', status: '进行中' }],
  events: [{ id: 'approval', name: '审核通过', before: { mesh: 'a'.repeat(1024) }, after: { mesh: 'b'.repeat(1024) } }],
}

test('designer startup cache omits audit snapshots while keeping timeline and original response intact', () => {
  const storage = storageWithLimit(256)
  cacheLinkedDesigner(storage, live)
  assert.deepEqual(linkedDesignerCache(storage), { ...live, events: [{ id: 'approval', name: '审核通过' }] })
  assert.equal(live.events[0].after.mesh.length, 1024)
})

test('quota pressure drops stale task state, never drafts or another account', () => {
  const raw = storageWithLimit(100)
  const storage = accountStorage(raw, 'designer')
  const other = accountStorage(raw, 'other')
  other.setItem(linkedCatalogKey, 'other projection')
  storage.setItem('clinivol-cad-project-1', 'draft')
  storage.setItem(linkedCatalogKey, JSON.stringify({ ...live, tasks: [{ status: '未开始' }], events: [] }))
  cacheLinkedDesigner(storage, live)
  assert.deepEqual(linkedDesignerCache(storage), { catalogMode: 'linked-only', tasks: [], events: [] })
  assert.equal(storage.getItem('clinivol-cad-project-1'), 'draft')
  assert.equal(other.getItem(linkedCatalogKey), 'other projection')
  assert.throws(() => storage.setItem('clinivol-cad-project-1', 'x'.repeat(200)), { name: 'QuotaExceededError' })
})

test('optional cache can be completely full or bounded even when the browser has free space', () => {
  assert.doesNotThrow(() => cacheLinkedDesigner(storageWithLimit(0), live))
  const storage = storageWithLimit(Infinity)
  cacheLinkedDesigner(storage, { ...live, tasks: [{ workNotes: 'a'.repeat(1024 * 1024) }] })
  assert.deepEqual(linkedDesignerCache(storage)?.tasks, [])
})
