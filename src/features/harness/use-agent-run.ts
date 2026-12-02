import { useEffect, useReducer, useRef } from 'react'
import { ZodError } from 'zod'
import { streamRun, type RunEvent } from './api'

export const runLabels = {
  idle: '待运行',
  running: '运行中',
  completed: '已完成',
  failed: '运行失败',
  stopped: '已停止',
}

type RunStatus = keyof typeof runLabels
type ToolStatus = 'running' | 'completed' | 'failed' | 'stopped'

export type ToolCall = {
  id: string
  name: string
  arguments: unknown
  status: ToolStatus
  output?: string
}

type RunState = {
  status: RunStatus
  prompt: string
  answer: string
  error: string
  sessionId: string
  tools: ToolCall[]
  eventCount: number
  elapsedMs: number | null
}

type Action =
  | RunEvent
  | { type: 'begin'; prompt: string }
  | { type: 'stop' }
  | { type: 'failure'; message: string }
  | { type: 'settle'; elapsedMs: number }

const initialState: RunState = {
  status: 'idle',
  prompt: '',
  answer: '',
  error: '',
  sessionId: '',
  tools: [],
  eventCount: 0,
  elapsedMs: null,
}

function closeTools(
  state: RunState,
  status: Extract<ToolStatus, 'stopped' | 'failed'>
) {
  return state.tools.map((tool) =>
    tool.status === 'running' ? { ...tool, status } : tool
  )
}

function reduceRun(state: RunState, action: Action): RunState {
  if (action.type === 'begin') {
    return { ...initialState, prompt: action.prompt, status: 'running' }
  }
  if (action.type === 'stop') {
    return { ...state, status: 'stopped', tools: closeTools(state, 'stopped') }
  }
  if (action.type === 'failure') {
    return {
      ...state,
      error: action.message,
      status: 'failed',
      tools: closeTools(state, 'failed'),
    }
  }
  if (action.type === 'settle') {
    return { ...state, elapsedMs: action.elapsedMs }
  }

  const next = { ...state, eventCount: state.eventCount + 1 }
  switch (action.type) {
    case 'run_start':
      return { ...next, sessionId: action.data.session_id }
    case 'tool_call':
      return {
        ...next,
        tools: [...state.tools, { ...action.data, status: 'running' }],
      }
    case 'tool_result':
      return {
        ...next,
        tools: state.tools.map((tool) =>
          tool.id === action.data.id
            ? {
                ...tool,
                output: action.data.output,
                status: action.data.is_error ? 'failed' : 'completed',
              }
            : tool
        ),
      }
    case 'answer':
      return { ...next, answer: action.data.text }
    case 'run_done':
      return { ...next, answer: action.data.answer, status: 'completed' }
    case 'run_error':
      return reduceRun(next, { type: 'failure', message: action.data.message })
  }
}

export function useAgentRun() {
  const [state, dispatch] = useReducer(reduceRun, initialState)
  const active = useRef<AbortController | null>(null)
  useEffect(() => () => active.current?.abort(), [])

  async function run(prompt: string) {
    const input = prompt.trim()
    if (!input || active.current) return
    const controller = new AbortController()
    active.current = controller
    dispatch({ type: 'begin', prompt: input })
    const started = performance.now()
    try {
      await streamRun(input, controller.signal, dispatch)
    } catch (error) {
      if (controller.signal.aborted) {
        dispatch({ type: 'stop' })
      } else {
        dispatch({
          type: 'failure',
          message:
            error instanceof ZodError || error instanceof SyntaxError
              ? '后端返回了无法识别的 SSE 事件。'
              : error instanceof Error
                ? error.message
                : '运行失败，请重试。',
        })
      }
    } finally {
      active.current = null
      dispatch({ type: 'settle', elapsedMs: performance.now() - started })
    }
  }

  return { state, run, stop: () => active.current?.abort() }
}
