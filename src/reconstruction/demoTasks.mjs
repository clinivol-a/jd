// Only the bundled local examples have a synthetic workspace. Never infer this
// from dataOrigin alone: server-backed orders can also use test data.
const examples = new Set(['001', '002', '003', '004', '006',
  'P301-1', 'P302-1', 'P303-1', 'P304-1', 'P305-1', 'P306-1', 'P307-1', 'P308-1'])

export const isDemoReconstructionId = id => examples.has(id)

export function isDemoReconstruction(task) {
  return task.taskType === '三维重建' && !task.sharedBusiness && task.dataOrigin !== 'production'
    && isDemoReconstructionId(task.id)
}
