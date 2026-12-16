export const defaultAnalysisType: 'linear-static'
export type AnalysisType = 'linear-static' | 'nonlinear-static' | 'modal' | 'harmonic' | 'transient'
export const analysisTypes: ReadonlyArray<{ id: AnalysisType; name: string; available: boolean }>
export function analysisAvailable(id?: string): boolean
export function analysisName(id?: string): string
