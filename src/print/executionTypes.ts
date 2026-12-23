export type ExecutionStatus =
  | 'pending'
  | 'sending'
  | 'printing'
  | 'paused'
  | 'unknown'
  | 'failed'
  | 'cancelled'
  | 'completed'

export type ExecutionMode = 'production' | 'test'
export type ExecutionSummary = {
  status: ExecutionStatus | 'awaiting-production'
  mode: ExecutionMode
  canExecute?: boolean
  lastId?: string
}
export type Printer = {
  id: string
  name: string
  preset: string
  process: string
  bed: [number, number, number]
  nozzle: number
  materials: string[]
  connection: 'connected' | 'disconnected' | 'unconfigured'
  state: 'idle' | 'busy' | 'error' | 'unknown'
  capabilities: ('pause' | 'resume' | 'cancel')[]
  // Presence blocks creation and start. A compatible disconnected printer can be queued.
  incompatible?: string
  startBlocked?: string
  revision?: number
  reason?: string
}

export type ExecutionJob = {
  id: string
  revision: number
  name: string
  taskId: string
  orderId: string
  planId: string
  resultId: string
  version: string
  mode: ExecutionMode
  fileId: string
  fileHash: string
  fileName: string
  deviceId: string
  deviceName: string
  device: Printer // frozen at creation for archived tasks
  status: ExecutionStatus
  operator: string
  createdAt: string
  updatedAt: string
  startedAt?: string
  endedAt?: string
  error?: string
  percent?: number
  layer?: number
  elapsed?: number
  remaining?: number
  actualGrams?: number
  pendingAction?: 'start' | 'pause' | 'resume' | 'cancel'
  events: { at: string; message: string; status: ExecutionStatus; actor: string }[]
}
export type ExecutionState = {
  mode: ExecutionMode
  canExecute: boolean
  canConfigure: boolean
  orderNo: string
  resultId: string
  version: string
  fileName: string
  fileHash: string
  devices: Printer[]
  jobs: ExecutionJob[] // newest first
}
export type ExecutionCommand = { taskId: string } & (
  | { action: 'create'; resultId: string; deviceId: string; expectedLastId: string | null }
  | { action: 'start' | 'pause' | 'resume' | 'cancel'; jobId: string; revision: number; confirmed: true }
)
export type PrinterCommand = Pick<Printer, 'id' | 'name' | 'preset' | 'nozzle' | 'materials'> & {
  taskId: string
  revision: number
}
