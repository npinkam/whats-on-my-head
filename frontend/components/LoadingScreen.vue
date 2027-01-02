<template>
  <div class="fixed inset-0 z-30" role="status">
    <!-- eslint-disable-next-line vue/no-v-html -->
    <div v-html="splash" />
    <p class="absolute inset-x-5 top-[calc(50%+min(5rem,15vh)+3rem)] text-center text-lg tabular-nums">{{ text }}</p>
  </div>
</template>

<script setup lang="ts">
import splash from '~/app/spa-loading-template.html?raw'

defineProps<{ text: string }>()
</script>
