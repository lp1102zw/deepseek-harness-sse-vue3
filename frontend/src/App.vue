<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import {
  ArrowUp, ArrowUpRight, Bot, ChevronRight, CircleCheck, CircleDot,
  LayoutDashboard, ListTree, MapPin, Moon, Radio, Sparkles, Square, Sun, Terminal,
} from '@lucide/vue'
import Badge from './components/ui/Badge.vue'
import Button from './components/ui/Button.vue'
import Card from './components/ui/Card.vue'
import { streamRun } from './stream.js'
import './dashboard.css'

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
const savedTheme = localStorage.getItem('harness-theme')
const dark = ref(savedTheme ? savedTheme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches)
const completedTools = computed(() => tools.value.filter((tool) => tool.status === 'complete').length)
let controller

watch(dark, (value) => {
  document.documentElement.classList.toggle('dark', value)
}, { immediate: true })

function toggleTheme() {
  dark.value = !dark.value
  localStorage.setItem('harness-theme', dark.value ? 'dark' : 'light')
}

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
      tools.value.push({ ...data, status: 'running', result: '', rows: [] })
      break
    case 'tool_result': {
      const tool = tools.value.find((entry) => entry.id === data.id)
      if (tool) {
        tool.status = data.is_error ? 'failed' : 'complete'
        tool.result = data.output
        tool.rows = outputRows(data.output)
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
  <div class="app-shell">
    <aside class="sidebar">
      <a class="brand" href="#workspace">
        <span class="brand-mark"><Sparkles :size="18" aria-hidden="true" /></span>
        <span><strong>DeepSeek Harness</strong><small>旅行预算助手</small></span>
      </a>
      <nav class="navigation" aria-label="工作区导航">
        <a class="nav-primary" href="#workspace"><LayoutDashboard :size="17" aria-hidden="true" />工作台</a>
        <a href="#tool-activity"><ListTree :size="17" aria-hidden="true" />工具轨迹</a>
      </nav>
      <div class="service-indicator" :data-connected="!!config" role="status">
        <span></span>{{ config ? '服务已连接' : '服务未连接' }}
      </div>
    </aside>

    <div class="app-content">
      <header class="topbar">
        <div class="breadcrumb"><span>工作区</span><ChevronRight :size="14" aria-hidden="true" /><strong>旅行预算</strong></div>
        <div class="top-controls">
          <Badge v-if="config" variant="outline" class="mode">
            <Radio :size="14" aria-hidden="true" />{{ config.mode === 'demo' ? '本地演示' : config.model }}
          </Badge>
          <Button
            type="button" variant="outline" size="icon" class="theme-button"
            :aria-label="dark ? '切换到浅色主题' : '切换到深色主题'" @click="toggleTheme"
          >
            <Sun v-if="dark" aria-hidden="true" /><Moon v-else aria-hidden="true" />
          </Button>
        </div>
      </header>

      <main id="workspace" class="workspace">
        <section class="hero" aria-labelledby="workspace-title">
          <div>
            <h1 id="workspace-title">智能体工作台</h1>
            <p>规划单人旅行，实时查看智能体如何查费用、算预算并生成答复。</p>
          </div>
          <div class="hero-art" aria-hidden="true">
            <div class="hero-orbit"><div class="hero-orbit-inner"></div></div>
            <div class="hero-symbol"><Bot :size="35" :stroke-width="1.45" /></div>
          </div>
        </section>

        <section class="overview" aria-label="本次运行概况">
          <Card class="metric">
            <div class="metric-label">运行状态 <CircleDot :size="17" aria-hidden="true" /></div>
            <p class="metric-value run-state" :data-state="state" role="status">{{ statusLabels[state] }}</p>
            <p class="metric-note">{{ sessionId ? '会话 ' + sessionId.slice(0, 8) : '等待新会话' }}</p>
          </Card>
          <Card class="metric">
            <div class="metric-label">工具调用 <Terminal :size="17" aria-hidden="true" /></div>
            <p class="metric-value">{{ tools.length }}</p>
            <p class="metric-note">{{ completedTools }} 次成功返回</p>
          </Card>
          <Card class="metric">
            <div class="metric-label">SSE 事件 <Radio :size="17" aria-hidden="true" /></div>
            <p class="metric-value">{{ eventCount }}</p>
            <p class="metric-note">{{ elapsed ? '耗时 ' + elapsed : '等待事件' }}</p>
          </Card>
        </section>

        <div class="panels">
          <section aria-labelledby="conversation-title">
            <Card class="panel conversation">
              <header class="panel-head">
                <h2 id="conversation-title"><Bot :size="18" aria-hidden="true" />任务对话</h2>
              </header>
              <div class="conversation-body">
                <div v-if="!sentPrompt" class="empty">
                  <span class="empty-mark"><MapPin :size="24" aria-hidden="true" /></span>
                  <h3>想去哪儿旅行？</h3>
                  <p>输入目的地、出行天数和预算，或试用下方示例。</p>
                </div>
                <template v-else>
                  <div class="user-entry">
                    <span class="message-label">你的任务</span>
                    <p>{{ sentPrompt }}</p>
                  </div>
                  <div class="assistant-entry">
                    <span class="assistant-mark"><Sparkles :size="17" aria-hidden="true" /></span>
                    <div class="reply">
                      <span class="message-label">智能体答复</span>
                      <div v-if="answer" class="answer" aria-live="polite">{{ answer }}</div>
                      <p v-else-if="running" class="waiting">正在处理任务…</p>
                      <p v-else-if="state === 'stopped'" class="waiting">已停止接收事件。</p>
                    </div>
                  </div>
                </template>
                <p v-if="error" class="error-message" role="alert">{{ error }}</p>
              </div>

              <div class="composer">
                <div class="examples">
                  <span>示例任务</span>
                  <Button
                    v-for="example in examples" :key="example.label" type="button"
                    variant="outline" size="sm" :disabled="running" @click="run(example.prompt)"
                  >
                    {{ example.label }} <ArrowUpRight aria-hidden="true" />
                  </Button>
                </div>
                <form class="prompt-form" @submit.prevent="run()">
                  <label class="sr-only" for="prompt">旅行任务</label>
                  <textarea id="prompt" v-model="prompt" placeholder="输入你的旅行计划…" rows="2" maxlength="2000" :disabled="running" @keydown.enter.exact="submitOnEnter"></textarea>
                  <Button v-if="running" type="button" variant="outline" @click="stop"><Square aria-hidden="true" />停止</Button>
                  <Button v-else type="submit" :disabled="!prompt.trim()">运行 <ArrowUp aria-hidden="true" /></Button>
                </form>
              </div>
            </Card>
          </section>

          <aside id="tool-activity" aria-labelledby="activity-title">
            <Card class="panel activity">
              <header class="panel-head">
                <h2 id="activity-title"><ListTree :size="18" aria-hidden="true" />工具轨迹</h2>
              </header>
              <div class="activity-body" aria-live="polite">
                <div v-if="!tools.length" class="empty-tools">
                  <Terminal :size="19" aria-hidden="true" />
                  <p>{{ running ? '等待智能体调用工具…' : '工具调用及返回结果将在此显示。' }}</p>
                </div>
                <ol v-else class="timeline">
                  <li v-for="tool in tools" :key="tool.id" class="tool">
                    <span class="timeline-mark">
                      <CircleCheck v-if="tool.status === 'complete'" :size="15" aria-hidden="true" />
                      <CircleDot v-else :size="15" aria-hidden="true" />
                    </span>
                    <article class="tool-card">
                      <div class="tool-heading">
                        <div>
                          <h3>{{ toolLabels[tool.name] || tool.name }}</h3>
                          <code>{{ tool.name }}</code>
                        </div>
                        <Badge variant="outline" class="tool-status" :data-state="tool.status">{{ statusLabels[tool.status] }}</Badge>
                      </div>
                      <div class="tool-arguments">
                        <span>参数</span>
                        <code>{{ displayValue(tool.arguments) }}</code>
                      </div>
                      <div v-if="tool.status === 'complete' || tool.status === 'failed'" class="tool-result">
                        <span>返回结果</span>
                        <dl v-if="tool.rows.length">
                          <div v-for="[key, value] in tool.rows" :key="key">
                            <dt>{{ key }}</dt><dd>{{ displayValue(value) }}</dd>
                          </div>
                        </dl>
                        <p v-else>{{ tool.result || '无输出' }}</p>
                      </div>
                    </article>
                  </li>
                </ol>
              </div>
            </Card>
          </aside>
        </div>
      </main>
    </div>
  </div>
</template>
