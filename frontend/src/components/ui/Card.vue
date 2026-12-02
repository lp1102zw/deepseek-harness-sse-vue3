<script setup>
import { cn } from './classes.js'

const props = defineProps({ class: null })
</script>

<template>
  <div
    data-slot="card"
    :class="cn('flex flex-col gap-6 rounded-xl border border-border bg-card py-6 text-card-foreground shadow-sm', props.class)"
  >
    <slot />
  </div>
</template>
