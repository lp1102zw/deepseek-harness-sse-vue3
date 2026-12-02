import { useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  Activity,
  ArrowUpRight,
  Bot,
  CircleAlert,
  CircleCheck,
  ListTree,
  MapPin,
  Radio,
  Send,
  Square,
  Terminal,
} from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Textarea } from '@/components/ui/textarea'
import { Header } from '@/components/layout/header'
import { Main } from '@/components/layout/main'
import { ThemeSwitch } from '@/components/theme-switch'
import { checkBackend } from './api'
import { runLabels, useAgentRun, type ToolCall } from './use-agent-run'

const examples = [
  {
    label: '杭州 · 2 天 1 夜',
    prompt: '杭州 2 天 1 夜，预算 800 元。请查询参考费用并计算剩余预算。',
  },
  {
    label: '成都 · 3 天 2 夜',
    prompt: '成都 3 天 2 夜，预算 1200 元。请查询参考费用并计算剩余预算。',
  },
]

const toolLabels: Record<string, string> = {
  lookup_destination: '查询目的地参考费用',
  calculate_budget: '计算旅行预算',
}

function formatValue(value: unknown) {
  return typeof value === 'string' ? value : (JSON.stringify(value) ?? '—')
}

function resultFields(output: string) {
  try {
    const value: unknown = JSON.parse(output)
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return Object.entries(value)
    }
  } catch {
    // The backend also supports plain-text tool results.
  }
  return []
}

function ToolResult({ tool }: { tool: ToolCall }) {
  const fields = tool.output ? resultFields(tool.output) : []
  return (
    <li className='space-y-2 rounded-lg border bg-muted/35 p-3 sm:p-4'>
      <div className='flex min-w-0 items-start justify-between gap-3'>
        <div className='min-w-0'>
          <h3 className='text-sm font-medium'>
            {toolLabels[tool.name] ?? tool.name}
          </h3>
          <code className='text-xs break-all text-muted-foreground'>
            {tool.name}
          </code>
        </div>
        <Badge variant={tool.status === 'failed' ? 'destructive' : 'outline'}>
          {tool.status === 'completed' && <CircleCheck aria-hidden='true' />}
          {runLabels[tool.status]}
        </Badge>
      </div>
      <div className='text-xs'>
        <span className='font-medium'>调用参数</span>
        <code className='mt-1 block rounded-md bg-background p-2 break-all'>
          {formatValue(tool.arguments)}
        </code>
      </div>
      {tool.output !== undefined && (
        <div className='border-t pt-2 text-xs'>
          <div className='mb-1.5 font-medium'>返回结果</div>
          {fields.length ? (
            <dl className='space-y-1.5'>
              {fields.map(([key, value]) => (
                <div
                  key={key}
                  className='grid grid-cols-[minmax(6rem,auto)_1fr] gap-2'
                >
                  <dt className='text-muted-foreground'>{key}</dt>
                  <dd className='break-words'>{formatValue(value)}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className='break-words whitespace-pre-wrap'>
              {tool.output || '无输出'}
            </p>
          )}
        </div>
      )}
    </li>
  )
}

export function HarnessWorkbench() {
  const health = useQuery({
    queryKey: ['harness', 'health'],
    queryFn: ({ signal }) => checkBackend(signal),
    retry: false,
  })
  const [prompt, setPrompt] = useState('')
  const { state, run, stop } = useAgentRun()
  const running = state.status === 'running'
  const completed = state.tools.filter(
    (tool) => tool.status === 'completed'
  ).length

  function runPrompt(input: string) {
    if (!input.trim() || running) return
    setPrompt('')
    void run(input)
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    runPrompt(prompt)
  }

  return (
    <>
      <Header fixed className='border-b bg-background'>
        <span className='truncate text-sm font-medium'>智能体工作台</span>
        <div className='ms-auto flex items-center gap-2'>
          <Badge
            variant={health.isError ? 'destructive' : 'outline'}
            role='status'
          >
            <Radio aria-hidden='true' />
            {health.data
              ? health.data.mode === 'demo'
                ? '本地演示'
                : health.data.model
              : health.isError
                ? '服务未连接'
                : '连接中'}
          </Badge>
          <ThemeSwitch />
        </div>
      </Header>

      <Main id='content' className='space-y-5'>
        <div>
          <h1 className='text-2xl font-semibold tracking-tight sm:text-3xl'>
            旅行预算工作台
          </h1>
          <p className='mt-1 text-sm text-muted-foreground'>
            输入目的地、天数和预算，实时查看智能体的工具调用与答复。
          </p>
        </div>

        {health.isError && (
          <Alert variant='destructive'>
            <CircleAlert aria-hidden='true' />
            <AlertTitle>无法连接到后端</AlertTitle>
            <AlertDescription className='flex flex-wrap items-center gap-2'>
              <p>请确认 FastAPI 已启动。</p>
              <Button
                size='sm'
                variant='outline'
                onClick={() => void health.refetch()}
              >
                重试连接
              </Button>
            </AlertDescription>
          </Alert>
        )}

        <section
          aria-label='本次运行概况'
          className='grid grid-cols-3 gap-2 sm:gap-4'
        >
          <Card className='gap-2 py-3 sm:py-4'>
            <CardHeader className='flex items-center justify-between gap-1 px-2 sm:px-4'>
              <CardDescription className='text-xs sm:text-sm'>
                运行状态
              </CardDescription>
              <Activity
                className='size-4 shrink-0 text-muted-foreground'
                aria-hidden='true'
              />
            </CardHeader>
            <CardContent className='px-2 sm:px-4'>
              <p role='status' className='text-base font-semibold sm:text-xl'>
                {runLabels[state.status]}
              </p>
              <p className='mt-1 text-xs text-muted-foreground'>
                {state.sessionId
                  ? `会话 ${state.sessionId.slice(0, 8)}`
                  : '等待新会话'}
              </p>
            </CardContent>
          </Card>
          <Card className='gap-2 py-3 sm:py-4'>
            <CardHeader className='flex items-center justify-between gap-1 px-2 sm:px-4'>
              <CardDescription className='text-xs sm:text-sm'>
                工具调用
              </CardDescription>
              <Terminal
                className='size-4 shrink-0 text-muted-foreground'
                aria-hidden='true'
              />
            </CardHeader>
            <CardContent className='px-2 sm:px-4'>
              <p className='text-base font-semibold tabular-nums sm:text-xl'>
                {state.tools.length}
              </p>
              <p className='mt-1 text-xs text-muted-foreground'>
                {completed} 次成功返回
              </p>
            </CardContent>
          </Card>
          <Card className='gap-2 py-3 sm:py-4'>
            <CardHeader className='flex items-center justify-between gap-1 px-2 sm:px-4'>
              <CardDescription className='text-xs sm:text-sm'>
                SSE 事件
              </CardDescription>
              <Radio
                className='size-4 shrink-0 text-muted-foreground'
                aria-hidden='true'
              />
            </CardHeader>
            <CardContent className='px-2 sm:px-4'>
              <p className='text-base font-semibold tabular-nums sm:text-xl'>
                {state.eventCount}
              </p>
              <p className='mt-1 text-xs text-muted-foreground'>
                {state.elapsedMs === null
                  ? '等待事件'
                  : `耗时 ${(state.elapsedMs / 1000).toFixed(1)} 秒`}
              </p>
            </CardContent>
          </Card>
        </section>

        <div className='grid gap-4 xl:grid-cols-[minmax(0,1.32fr)_minmax(0,1fr)]'>
          <Card
            className='min-w-0 gap-4'
            role='region'
            aria-labelledby='conversation'
          >
            <CardHeader>
              <CardTitle id='conversation' className='flex items-center gap-2'>
                <Bot className='size-4' aria-hidden='true' />
                任务对话
              </CardTitle>
            </CardHeader>
            <CardContent className='flex min-h-56 flex-1 flex-col gap-3'>
              {!state.prompt ? (
                <div className='grid min-h-52 place-content-center justify-items-center gap-2 rounded-lg border border-dashed text-center'>
                  <MapPin
                    className='size-5 text-muted-foreground'
                    aria-hidden='true'
                  />
                  <p className='text-sm text-muted-foreground'>
                    输入旅行计划，或运行下方示例。
                  </p>
                </div>
              ) : (
                <>
                  <div className='ms-auto max-w-[95%] rounded-lg bg-muted px-3 py-2'>
                    <p className='text-xs text-muted-foreground'>你的任务</p>
                    <p className='mt-1 text-sm break-words whitespace-pre-wrap'>
                      {state.prompt}
                    </p>
                  </div>
                  <div className='flex items-start gap-3'>
                    <span className='grid size-8 shrink-0 place-items-center rounded-lg border bg-muted'>
                      <Bot className='size-4' aria-hidden='true' />
                    </span>
                    <div className='min-w-0 space-y-1'>
                      <p className='text-xs text-muted-foreground'>
                        智能体答复
                      </p>
                      <p
                        aria-live='polite'
                        className='text-sm leading-relaxed break-words whitespace-pre-wrap'
                      >
                        {state.answer ||
                          (running
                            ? '正在处理任务…'
                            : state.status === 'stopped'
                              ? '已停止接收事件。'
                              : '')}
                      </p>
                    </div>
                  </div>
                </>
              )}
              {state.error && (
                <Alert variant='destructive'>
                  <CircleAlert aria-hidden='true' />
                  <AlertTitle>任务未完成</AlertTitle>
                  <AlertDescription>{state.error}</AlertDescription>
                </Alert>
              )}
            </CardContent>
            <CardFooter className='flex-col items-stretch gap-3 border-t pt-4'>
              <div className='flex flex-wrap items-center gap-2'>
                {examples.map((example) => (
                  <Button
                    key={example.label}
                    type='button'
                    variant='outline'
                    size='sm'
                    disabled={running}
                    onClick={() => runPrompt(example.prompt)}
                  >
                    {example.label}
                    <ArrowUpRight aria-hidden='true' />
                  </Button>
                ))}
              </div>
              <form className='flex items-end gap-2' onSubmit={submit}>
                <label className='sr-only' htmlFor='travel-prompt'>
                  旅行任务
                </label>
                <Textarea
                  id='travel-prompt'
                  className='min-w-0'
                  value={prompt}
                  placeholder='例如：杭州 2 天 1 夜，预算 800 元…'
                  rows={2}
                  maxLength={2000}
                  disabled={running}
                  onChange={(event) => setPrompt(event.target.value)}
                  onKeyDown={(event) => {
                    if (
                      event.key === 'Enter' &&
                      !event.shiftKey &&
                      !event.nativeEvent.isComposing
                    ) {
                      event.preventDefault()
                      event.currentTarget.form?.requestSubmit()
                    }
                  }}
                />
                {running ? (
                  <Button type='button' variant='outline' onClick={stop}>
                    <Square aria-hidden='true' />
                    停止
                  </Button>
                ) : (
                  <Button type='submit' disabled={!prompt.trim()}>
                    <Send aria-hidden='true' />
                    运行
                  </Button>
                )}
              </form>
            </CardFooter>
          </Card>

          <Card
            className='min-w-0 gap-4'
            role='region'
            aria-labelledby='activity'
          >
            <CardHeader>
              <CardTitle id='activity' className='flex items-center gap-2'>
                <ListTree className='size-4' aria-hidden='true' />
                工具轨迹
              </CardTitle>
            </CardHeader>
            <CardContent aria-live='polite'>
              {state.tools.length ? (
                <ol className='space-y-2'>
                  {state.tools.map((tool) => (
                    <ToolResult key={tool.id} tool={tool} />
                  ))}
                </ol>
              ) : (
                <p className='rounded-lg border border-dashed p-5 text-sm text-muted-foreground'>
                  {running
                    ? '等待智能体调用工具…'
                    : '工具调用参数和返回结果将在这里显示。'}
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      </Main>
    </>
  )
}
