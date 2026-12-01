<script setup>
import { onMounted, ref } from 'vue'
import { streamRun } from './stream.js'
import './style.css'

const examples = [
  { label: '杭州 · 2 天 1 夜', prompt: '帮我规划杭州 2 天 1 夜的旅行，预算 800 元，查一下当地参考费用并计算剩余预算。' },
  { label: '成都 · 3 天 2 夜', prompt: '帮我规划成都 3 天 2 夜的旅行，预算 1200 元，查一下当地参考费用并计算剩余预算。' },
]

const toolLabels = {
  lookup_destination: '查询目的地参考费用',
  calculate_budget: '计算旅行预算',
}

const statusLabels = {
  ready: '待运行',
  running: '运行中',
  complete: '已完成',
  failed: '运行失败',
  stopped: '已停止',
}

const config = ref(null)
const prompt = ref('')
const sentPrompt = ref('')
const answer = ref('')
const state = ref('ready')
const error = ref('')
const tools = ref([])
const eventCount = ref(0)
const sessionId = ref('')
const elapsed = ref('')
const running = ref(false)
let controller

async function connect() {
  try {
    const response = await fetch('/api/health')
    if (!response.ok) throw new Error()
    config.value = await response.json()
  } catch {
    error.value = '无法连接服务，请确认后端已启动后重试。'
  }
}

onMounted(connect)

function receive(event, data) {
  eventCount.value += 1
  switch (event) {
    case 'run_start':
      sessionId.value = data.session_id
      break
    case 'tool_call':
      tools.value.push({ ...data, status: 'running', result: '' })
      break
    case 'tool_result': {
      const tool = tools.value.find((entry) => entry.id === data.id)
      if (tool) {
        tool.status = data.is_error ? 'failed' : 'complete'
        tool.result = data.output
      }
      break
    }
    case 'answer':
      answer.value = data.text
      break
    case 'run_done':
      answer.value = data.answer
      state.value = 'complete'
      break
    case 'run_error':
      error.value = data.message
      state.value = 'failed'
      break
  }
}

async function run(text = prompt.value) {
  if (!text.trim() || running.value) return
  if (!config.value) await connect()
  if (!config.value || running.value) return
  prompt.value = ''
  sentPrompt.value = text.trim()
  answer.value = ''
  tools.value = []
  error.value = ''
  eventCount.value = 0
  sessionId.value = ''
  elapsed.value = ''
  state.value = 'running'
  running.value = true
  controller = new AbortController()
  const started = performance.now()
  try {
    await streamRun(sentPrompt.value, controller.signal, receive)
    if (state.value === 'running') throw new Error('SSE 连接提前结束，请重试。')
  } catch (reason) {
    if (controller.signal.aborted) {
      state.value = 'stopped'
    } else {
      error.value = reason.message
      state.value = 'failed'
    }
  } finally {
    for (const tool of tools.value) {
      if (tool.status === 'running') tool.status = state.value
    }
    elapsed.value = ((performance.now() - started) / 1000).toFixed(1) + ' s'
    controller = undefined
    running.value = false
  }
}

function stop() {
  controller?.abort()
}

function submitOnEnter(event) {
  if (event.isComposing) return
  event.preventDefault()
  run()
}

function displayValue(value) {
  return typeof value === 'object' ? JSON.stringify(value) : String(value)
}

function outputRows(text) {
  try {
    const value = JSON.parse(text)
    if (value && typeof value === 'object' && !Array.isArray(value)) return Object.entries(value)
  } catch {
    // Harness also supports plain-text tool results.
  }
  return []
}
</script>

<template>
  <header class="topbar">
    <div class="top-inner">
      <div class="brand">
        <span class="brand-mark" aria-hidden="true">✳</span>
        <span>DeepSeek Harness</span>
      </div>
      <div class="connection" :class="{ disconnected: !config }">
        <span class="dot"></span>{{ config ? '服务已连接' : '服务未连接' }}
      </div>
    </div>
  </header>

  <main class="workspace">
    <section class="intro">
      <div>
        <h1>智能体工作台<span>.</span></h1>
        <p>规划一趟旅行，实时查看智能体如何查费用、算预算并生成答复。</p>
      </div>
      <div v-if="config" class="mode">
        <span class="dot"></span>{{ config.mode === 'demo' ? '本地演示端点' : config.model }}
      </div>
    </section>

    <div class="panels">
      <section class="panel conversation" aria-labelledby="conversation-title">
        <header class="panel-head">
          <h2 id="conversation-title"><span aria-hidden="true">↗</span> 任务对话</h2>
          <div class="status" :class="state"><span class="dot"></span>{{ statusLabels[state] }}</div>
        </header>

        <div class="conversation-body">
          <div v-if="!sentPrompt" class="empty">
            <span class="empty-mark" aria-hidden="true">✳</span>
            <h3>想去哪儿旅行？</h3>
            <p>输入目的地、出行天数和预算，或试用下方示例。</p>
          </div>
          <template v-else>
            <div class="user-entry">
              <span class="message-label">你的任务</span>
              <p>{{ sentPrompt }}</p>
            </div>
            <div class="assistant-entry">
              <span class="assistant-mark" aria-hidden="true">✳</span>
              <div class="reply">
                <span class="message-label">智能体答复</span>
                <div v-if="answer" class="answer" aria-live="polite">{{ answer }}</div>
                <p v-else-if="running" class="waiting">正在处理任务<span aria-hidden="true">…</span></p>
                <p v-else-if="state === 'stopped'" class="waiting">已停止接收事件。</p>
              </div>
            </div>
          </template>
          <p v-if="error" class="error-message" role="alert">{{ error }}</p>
        </div>

        <div class="composer">
          <div class="examples">
            <span>试试</span>
            <button v-for="example in examples" :key="example.label" type="button" :disabled="running" @click="run(example.prompt)">
              {{ example.label }} <span aria-hidden="true">↗</span>
            </button>
          </div>
          <form class="prompt-form" @submit.prevent="run()">
            <label class="sr-only" for="prompt">旅行任务</label>
            <textarea id="prompt" v-model="prompt" placeholder="输入你的旅行计划…" rows="2" maxlength="2000" :disabled="running" @keydown.enter.exact="submitOnEnter"></textarea>
            <button v-if="running" type="button" class="submit" @click="stop">停止 <span aria-hidden="true">■</span></button>
            <button v-else type="submit" class="submit" :disabled="!prompt.trim()">运行 <span aria-hidden="true">↑</span></button>
          </form>
        </div>
      </section>

      <aside class="panel activity" aria-labelledby="activity-title">
        <header class="panel-head">
          <h2 id="activity-title"><span aria-hidden="true">≋</span> 工具轨迹</h2>
          <span class="event-count">{{ eventCount }} 条 SSE 事件</span>
        </header>
        <div class="activity-body" aria-live="polite">
          <div v-if="!tools.length" class="empty-tools">
            <p>{{ running ? '等待智能体调用工具…' : '工具调用及返回结果将在此显示。' }}</p>
          </div>
          <ol v-else class="timeline">
            <li v-for="tool in tools" :key="tool.id" class="tool">
              <span class="timeline-dot" aria-hidden="true"></span>
              <article class="tool-card">
                <div class="tool-heading">
                  <div>
                    <h3>{{ toolLabels[tool.name] || tool.name }}</h3>
                    <code>{{ tool.name }}</code>
                  </div>
                  <span class="tool-status" :class="tool.status">{{ statusLabels[tool.status] }}</span>
                </div>
                <div class="tool-arguments">
                  <span>参数</span>
                  <code>{{ displayValue(tool.arguments) }}</code>
                </div>
                <div v-if="tool.status === 'complete' || tool.status === 'failed'" class="tool-result">
                  <span>返回结果</span>
                  <dl v-if="outputRows(tool.result).length">
                    <div v-for="[key, value] in outputRows(tool.result)" :key="key">
                      <dt>{{ key }}</dt><dd>{{ displayValue(value) }}</dd>
                    </div>
                  </dl>
                  <p v-else>{{ tool.result || '无输出' }}</p>
                </div>
              </article>
            </li>
          </ol>
        </div>
        <footer class="activity-foot">
          <span>{{ sessionId ? '会话 ' + sessionId.slice(0, 8) : '等待会话' }}</span>
          <span v-if="elapsed">耗时 {{ elapsed }}</span>
        </footer>
      </aside>
    </div>
  </main>
</template>
