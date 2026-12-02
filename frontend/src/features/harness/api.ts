import { z } from 'zod'

const healthSchema = z.object({
  status: z.literal('ok'),
  mode: z.enum(['demo', 'live']),
  model: z.string(),
})

const events = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('run_start'),
    data: z.object({ session_id: z.string(), mode: healthSchema.shape.mode }),
  }),
  z.object({
    type: z.literal('tool_call'),
    data: z.object({
      id: z.string(),
      name: z.string(),
      arguments: z.unknown(),
    }),
  }),
  z.object({
    type: z.literal('tool_result'),
    data: z.object({
      id: z.string(),
      output: z.string(),
      is_error: z.boolean(),
    }),
  }),
  z.object({
    type: z.literal('answer'),
    data: z.object({ text: z.string() }),
  }),
  z.object({
    type: z.literal('run_done'),
    data: z.object({ answer: z.string() }),
  }),
  z.object({
    type: z.literal('run_error'),
    data: z.object({ message: z.string() }),
  }),
])

const eventTypes = new Set<string>(
  events.options.map((event) => event.shape.type.value)
)
const frameBoundary = /\r?\n\r?\n/

export type RunEvent = z.infer<typeof events>

export async function checkBackend(signal: AbortSignal) {
  const response = await fetch('/api/health', { signal })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return healthSchema.parse(await response.json())
}

function parseFrame(frame: string) {
  let type = ''
  const data: string[] = []
  for (const line of frame.split(/\r?\n/)) {
    if (line.startsWith('event:')) type = line.slice(6).trim()
    if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''))
  }
  if (!data.length || !eventTypes.has(type)) return
  return events.parse({ type, data: JSON.parse(data.join('\n')) })
}

export async function streamRun(
  prompt: string,
  signal: AbortSignal,
  onEvent: (event: RunEvent) => void
) {
  const response = await fetch('/api/agent/stream', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
    },
    body: JSON.stringify({ prompt }),
    signal,
  })
  if (!response.ok) throw new Error(`运行请求失败（HTTP ${response.status}）。`)
  if (
    !response.body ||
    !response.headers.get('content-type')?.includes('text/event-stream')
  ) {
    throw new Error('后端未返回 SSE 事件流。')
  }

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) throw new Error('SSE 连接提前结束，请重试。')
      buffer += value
      let boundary = frameBoundary.exec(buffer)
      while (boundary) {
        const event = parseFrame(buffer.slice(0, boundary.index))
        buffer = buffer.slice(boundary.index + boundary[0].length)
        if (event) {
          onEvent(event)
          if (event.type === 'run_done' || event.type === 'run_error') return
        }
        boundary = frameBoundary.exec(buffer)
      }
    }
  } finally {
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}
