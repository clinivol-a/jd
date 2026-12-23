import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { createArtifactManager } from '../scripts/local-artifacts.mjs'
import { defaultFeaMaterials, ProjectNameCatalog } from '../server/unified/projectNames.mjs'
import { doctorAccountDirectory } from '../server/doctor/legacyDemoPhones.mjs'

const admin = { id: 'admin', role: 'super_admin', status: 'approved', name: '管理员' }
const sales = { id: 'sales', role: 'sales', status: 'approved', permissions: ['sales:landing'] }
const directory = (projectNames) => doctorAccountDirectory({
  projectNames, state: { doctors: [] }, institutions: { snapshot: () => ({ doctors: [] }) },
})

test('the two fields have separate records, endpoints, permissions and audit events', () => {
  const catalog = new ProjectNameCatalog()
  const original = catalog.list(sales)
  assert.equal(original.items.length, 7)
  assert.deepEqual(original, catalog.list(admin))
  assert(!original.items.some((item) => 'materials' in item))
  assert.deepEqual(directory(catalog).feaMaterials, defaultFeaMaterials)
  for (const actor of [sales, { ...sales, role: 'designer' }, { ...sales, role: 'admin' }]) {
    assert.throws(() => catalog.listMaterials(actor), { status: 403 })
    assert.throws(() => catalog.materialCommand(actor, { action: 'create', name: 'PEEK' }), { status: 403 })
  }
  const { item } = catalog.materialCommand(admin, { action: 'create', name: '  氧化铝（Al₂O₃）  ' })
  assert.equal(item.name, '氧化铝（Al₂O₃）')
  assert.equal(directory(catalog).feaMaterials.at(-1), item.name)
  assert.deepEqual(catalog.list(sales), original)
  const project = catalog.command(admin, { action: 'create', name: 'PEEK', materials: ['旧客户端提交'] }).item
  assert(!('materials' in project))
  assert.deepEqual(catalog.materialCommand(admin, { action: 'create', name: project.name }).item.name, 'PEEK')
  assert.throws(() => catalog.materialCommand(admin, { action: 'edit', id: project.id, name: '新名称', version: 1 }), { status: 404 })
  assert.throws(() => catalog.command(admin, { action: 'status', id: item.id, status: '已停用', version: 1 }), { status: 404 })
  assert.deepEqual(catalog.snapshot().events.map((event) => event.type), ['fea-material-create', 'project-name-create', 'fea-material-create'])
  assert(!directory(catalog).feaMaterials.includes('旧客户端提交'))
})

test('the material catalog checks invalid, normalized duplicate and stale names without losing the displayed formula', () => {
  const catalog = new ProjectNameCatalog()
  const { item } = catalog.materialCommand(admin, { action: 'create', name: 'PEEK' })
  const before = catalog.snapshot()
  for (const name of [[], null, '', ' ', 1, {}, '<钛>', '铝\n钛', 'a'.repeat(121)]) {
    assert.throws(() => catalog.materialCommand(admin, { action: 'create', name }), { status: 422 })
  }
  for (const name of ['ＰＥＥＫ', 'pe ek']) {
    assert.throws(() => catalog.materialCommand(admin, { action: 'create', name }), { status: 409 })
  }
  const edit = { action: 'edit', id: item.id, version: item.version, name: '氧化铝（Al₂O₃）' }
  catalog.materialCommand(admin, { ...edit, name: item.name })
  assert.deepEqual(catalog.snapshot(), before)
  const changed = catalog.materialCommand(admin, edit).item
  assert.equal(changed.version, 2)
  assert.equal(changed.name, edit.name)
  assert.throws(() => catalog.materialCommand(admin, edit), { status: 409 })
  assert.throws(() => catalog.materialCommand(admin, { action: 'create', name: '氧化铝(Al2O3)' }), { status: 409 })
  const event = catalog.snapshot().events.at(-1)
  assert.equal(event.actorId, admin.id)
  assert.equal(event.before.name, item.name)
  assert.equal(event.after.name, changed.name)
})

test('only enabled materials reach the shared directory, including an explicitly empty selection', () => {
  const catalog = new ProjectNameCatalog()
  const projects = directory(catalog).projectNames
  for (const { id, version } of catalog.listMaterials(admin).items) {
    catalog.materialCommand(admin, { action: 'status', id, version, status: '已停用' })
  }
  assert.deepEqual(directory(catalog).feaMaterials, [])
  const { id, version, name } = catalog.listMaterials(admin).items[0]
  assert.throws(() => catalog.materialCommand(admin, { action: 'create', name }), { status: 409 })
  catalog.materialCommand(admin, { action: 'status', id, version, status: '已启用' })
  assert.deepEqual(directory(catalog).feaMaterials, [name])
  assert.deepEqual(directory(catalog).projectNames, projects)
})

test('pre-material and project-specific catalogs migrate on read without changing history or reviving renamed materials', () =>
  createArtifactManager().withRun('fea-catalog', async ({ directory: folder }) => {
    const rows = [
      { id: 'PN-1', version: 5, name: '历史项目', status: '已启用' },
      { id: 'PN-2', version: 3, name: '项目二', status: '已启用', materials: ['PEEK', '钛合金'] },
      { id: 'PN-3', version: 2, name: '项目三', status: '已停用', materials: ['ＰＥＥＫ', '氧化铝（Al₂O₃）'] },
    ]
    const file = join(folder, 'project-names.json')
    const old = JSON.stringify({ schema: 1, items: rows, events: [{ after: rows[1] }] })
    writeFileSync(file, old)
    const catalog = new ProjectNameCatalog({ directory: folder })
    assert.deepEqual(directory(catalog).feaMaterials, [...defaultFeaMaterials, 'PEEK', '氧化铝（Al₂O₃）'])
    assert.equal(readFileSync(file, 'utf8'), old)
    const { id, version } = catalog.listMaterials(admin).items.find(({ name }) => name === 'PEEK')
    catalog.materialCommand(admin, { action: 'edit', id, version, name: 'PEEK2' })
    const reloaded = new ProjectNameCatalog({ directory: folder })
    const { items, events } = reloaded.snapshot()
    assert.deepEqual(items, rows.map(({ materials, ...row }) => row))
    assert.deepEqual(events[0].after, rows[1])
    assert.deepEqual(directory(reloaded).feaMaterials, [...defaultFeaMaterials, 'PEEK2', '氧化铝（Al₂O₃）'])
    assert.equal(reloaded.listMaterials(admin).items.find((item) => item.id === id).version, 2)
  }))
