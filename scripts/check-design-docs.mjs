// Check the Git index so an untracked local document cannot mask a broken handoff.
import { execFileSync } from 'node:child_process'
import { posix as path } from 'node:path'
import { readdirSync } from 'node:fs'

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })
const tracked = new Set(git('ls-files', '-z').split('\0').filter(Boolean))
const index = 'design-system/README.md'
const progress = 'docs/PROJECT_STATUS.md'
const guides = readdirSync('design-system').filter(name => /\.(md|json)$/.test(name)).map(name => 'design-system/' + name)
const core = ['AGENTS.md', 'design-system/tokens.md', 'design-system/icons.md', 'design-system/component-rules.md', 'design-system/ui-ux-consistency.md', 'docs/product/field-dictionary.md']
const releaseGuides = [
  'docs/HANDOFF_20261223_R2_CHANGES.md',
  'docs/HANDOFF_20261223_CHANGES.md',
  'docs/RECONSTRUCTION_LOCAL_MODELS.md',
  'docs/reconstruction-foot-ai.md',
  'docs/print-engine-20261217.md',
  'docs/print-20261217/business.md',
  'docs/print-20261217/api.md',
  'docs/print-20261217-r2/roles.md',
  'docs/print-20261217-r2/execution.md',
  'docs/review-1221/workflow.md',
  'docs/review-1221/imaging.md',
  'docs/review-1221/panels.md',
  'docs/review-1221/reconstruction.md',
]
const files = new Set([...releaseGuides, 'README.md', 'START_HERE.md', index, progress, 'DESIGN.md', 'PRODUCT.md', 'docs/tree-interactions-20261211/DEVELOPER_HANDOFF.md', 'docs/HANDOFF_20261214_CHANGES.md', 'docs/HANDOFF_20261216_CHANGES.md', 'docs/fea-20261214.md', ...core, ...guides])
const missing = new Set()
const indexed = new Set()
let checked = 0
for (const file of files) {
  if (!tracked.has(file)) {
    missing.add('未纳入 Git  ' + file)
    continue
  }
  if (!file.endsWith('.md')) continue
  const text = git('show', ':' + file)
  const links = new Set()
  for (const [, href] of text.matchAll(/\]\(([^)\s]+)\)/g)) {
    if (/^(?:[a-z]+:|#|\/\/)/i.test(href)) continue
    const target = path.join(path.dirname(file), decodeURIComponent(href.split(/[?#]/)[0]))
    checked++
    if (!tracked.has(target) && !tracked.has(path.join(target, 'README.md'))) {
      missing.add(file + ' 引用了缺失文件 ' + target)
    }
    links.add(target)
    if (file === index) indexed.add(target)
  }
  if (['README.md', 'START_HERE.md'].includes(file) && !links.has(index)) missing.add(file + ' 缺少规范总目录入口')
  if (['README.md', 'START_HERE.md', index].includes(file) && !links.has(progress)) missing.add(file + ' 缺少项目进度入口')
}
for (const guide of new Set([...core, ...guides])) {
  if (guide !== index && !indexed.has(guide)) missing.add('总目录未收录 ' + guide)
}
if (missing.size) {
  console.error([...missing].join('\n'))
  process.exitCode = 1
} else {
  console.log('设计规范检查通过，共 ' + core.length + ' 份核心文档，' + checked + ' 条仓库内链接。')
}
