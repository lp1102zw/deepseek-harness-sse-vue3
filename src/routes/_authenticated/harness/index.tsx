import { createFileRoute } from '@tanstack/react-router'
import { HarnessWorkbench } from '@/features/harness'

export const Route = createFileRoute('/_authenticated/harness/')({
  component: HarnessWorkbench,
})
