<template>
  <div class="flex flex-wrap items-center gap-x-2 gap-y-1 sm:flex-nowrap sm:gap-x-4">
    <button class="chip w-[8.5rem] shrink-0" :aria-pressed="fast" @click="emit('fast', !fast)">
      {{ fast ? 'Normal speed' : 'Speed up time' }}
    </button>
    <label class="flex min-w-0 flex-1 flex-col rounded-2xl bg-ink/75 ring-1 ring-white/25 px-3.5 py-1.5 text-[15px] font-medium">
      <span class="tabular-nums">{{ text }}</span>
      <input
        type="range"
        min="0"
        :max="LOOKAHEAD_MINUTES"
        :value="minutes"
        class="w-full accent-sun"
        aria-label="Time, up to a day ahead"
        :aria-valuetext="text"
        @input="emit('minutes', Number(($event.target as HTMLInputElement).value))"
      >
    </label>
    <button class="link shrink-0 text-[15px] max-sm:w-full max-sm:text-right" :class="minutes < 1 && 'invisible'" @click="emit('minutes', 0)">Back to now</button>
  </div>
</template>

<script setup lang="ts">
import { LOOKAHEAD_MINUTES } from '~/composables/useSkyClock'

defineProps<{ minutes: number, fast: boolean, text: string }>()
const emit = defineEmits<{ minutes: [minutes: number], fast: [on: boolean] }>()
</script>
