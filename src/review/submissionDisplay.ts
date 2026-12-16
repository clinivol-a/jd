type Submission = { id: string; version: string }

// The service assigns V01, V02, … independently for each task.
export function submissionLabel(version: string) {
  const number = /^V0*([1-9]\d*)$/.exec(version)?.[1]
  return number ? `第 ${number} 次提交` : version
}

// Compare only submissions of the same task, never the upstream CAD model.
export function historicalResultLabel(shown?: Submission, current?: Submission | null) {
  if (!shown || !current || (shown.id === current.id && shown.version === current.version)) return undefined
  return `历史成果 · ${shown.version}`
}
