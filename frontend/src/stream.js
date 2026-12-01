export async function streamRun(prompt, signal, receive) {
  const response = await fetch('/api/agent/stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
    body: JSON.stringify({ prompt }),
    signal,
  })
  if (!response.ok) throw new Error(`请求失败（HTTP ${response.status}）。`)
  if (!response.body || !response.headers.get('content-type')?.includes('text/event-stream')) {
    throw new Error('服务端未返回 SSE 事件流。')
  }

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  const separator = /\r?\n\r?\n/
  let buffer = ''
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) return
      buffer += value
      let boundary
      while ((boundary = separator.exec(buffer))) {
        readFrame(buffer.slice(0, boundary.index), receive)
        buffer = buffer.slice(boundary.index + boundary[0].length)
      }
    }
  } finally {
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

function readFrame(frame, receive) {
  let event = 'message'
  const data = []
  for (const line of frame.split(/\r?\n/)) {
    if (line.startsWith('event:')) event = line.slice(6).trim()
    if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''))
  }
  if (data.length) receive(event, JSON.parse(data.join('\n')))
}
