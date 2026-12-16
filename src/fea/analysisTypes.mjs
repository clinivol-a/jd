export const defaultAnalysisType = 'linear-static'
export const analysisTypes = [
  { id: defaultAnalysisType, name: '线性静力分析', available: true },
  { id: 'nonlinear-static', name: '非线性静力分析', available: false },
  { id: 'modal', name: '模态分析', available: false },
  { id: 'harmonic', name: '谐响应分析', available: false },
  { id: 'transient', name: '瞬态动力分析', available: false },
]
export const analysisAvailable = (id = defaultAnalysisType) =>
  analysisTypes.some((type) => type.id === id && type.available)
export const analysisName = (id = defaultAnalysisType) => analysisTypes.find((type) => type.id === id)?.name || id
