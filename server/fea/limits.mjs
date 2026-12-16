import { readFileSync } from 'node:fs'
const profiles = JSON.parse(readFileSync(new URL('./limits.json', import.meta.url), 'utf8'))
export const analysisLimits = (local = false) => Object.freeze(profiles[local ? 'local' : 'standard'])
