import type { FlowEvent } from '../App'
import type { SharedDesigner } from './unifiedClient'

export const linkedCatalogKey = 'unified-linked-designer-v1'
// Bound the optional startup snapshot so growing audit history leaves room for local projects.
const maxCatalogChars = 768 * 1024
const emptyCatalog = JSON.stringify({ catalogMode: 'linked-only', tasks: [], events: [] })

export function linkedDesignerCache(storage: Storage): SharedDesigner | null {
  try {
    const value = JSON.parse(storage.getItem(linkedCatalogKey) || 'null')
    return value?.catalogMode === 'linked-only' && Array.isArray(value.tasks) && Array.isArray(value.events)
      ? value : null
  } catch {
    return null
  }
}

// Only for disposable projections and UI preferences. Project and draft saves must report failures.
export function cacheDesignerValue(storage: Storage, key: string, value: string) {
  try {
    storage.setItem(key, value)
    return true
  } catch (error) {
    if (error instanceof DOMException && ['QuotaExceededError', 'SecurityError'].includes(error.name)) return false
    throw error
  }
}

export function cacheLinkedDesigner(storage: Storage, result: SharedDesigner) {
  // before/after are full server audit records, not part of the timeline shown on startup.
  const events = result.events.map(({ before, after, ...event }: FlowEvent & { before?: unknown; after?: unknown }) => event)
  const snapshot = JSON.stringify({ catalogMode: result.catalogMode, tasks: result.tasks, events })
  if (snapshot.length <= maxCatalogChars && cacheDesignerValue(storage, linkedCatalogKey, snapshot)) return
  // Replace an outdated projection without touching drafts, saved geometry or another account.
  cacheDesignerValue(storage, linkedCatalogKey, emptyCatalog)
}
