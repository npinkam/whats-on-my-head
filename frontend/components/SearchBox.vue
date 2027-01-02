<template>
  <form class="relative w-full" role="search" @submit.prevent="choose(options[active] ?? options[0])">
    <label :for="id" class="mb-1.5 block font-semibold">{{ label }}</label>
    <input
      :id="id"
      v-model="query"
      type="text"
      role="combobox"
      autocomplete="off"
      spellcheck="false"
      aria-autocomplete="list"
      :aria-expanded="options.length > 0"
      :aria-controls="`${id}-options`"
      class="w-full rounded-full bg-white px-5 py-3 text-lg text-ink"
      @keydown.down.prevent="active = Math.min(active + 1, options.length - 1)"
      @keydown.up.prevent="active = Math.max(active - 1, 0)"
      @keydown.esc="clear"
    >
    <p class="min-h-6 pt-1 text-[15px]" role="status">{{ message }}</p>
    <ul
      v-if="options.length"
      :id="`${id}-options`"
      role="listbox"
      class="absolute inset-x-0 z-20 overflow-hidden rounded-2xl bg-white py-1.5 text-ink"
      :class="opensUp ? 'bottom-full mb-2 max-h-[50dvh] overflow-y-auto' : 'top-full -mt-5'"
    >
      <li
        v-for="(option, i) in options"
        :key="option.key"
        role="option"
        :aria-selected="i === active"
        class="cursor-pointer px-5 py-2"
        :class="i === active && 'bg-sun'"
        @mouseenter="active = i"
        @mousedown.prevent="choose(option)"
      >
        <span class="font-semibold">{{ option.title }}</span>
        <span class="ml-2 text-[15px]">{{ option.detail }}</span>
      </li>
    </ul>
  </form>
</template>

<script setup lang="ts" generic="T extends { key: string | number, title: string, detail: string }">
const props = defineProps<{
  label: string
  find: (query: string) => Promise<T[]> | T[]
  nothing: string
  broken: string
  /** Results to show while `find` is running. */
  instant?: (query: string) => T[]
  opensUp?: boolean
}>()
const emit = defineEmits<{ choose: [option: T] }>()

const MAX_OPTIONS = 6
const id = useId()
const query = ref('')
const options = shallowRef<T[]>([])
const active = ref(0)
const message = ref('')
let timer: ReturnType<typeof setTimeout> | undefined
let latest = 0

watch(query, (value) => {
  clearTimeout(timer)
  const request = ++latest
  message.value = ''
  options.value = []
  active.value = 0
  const name = value.trim()
  if (name.length < 2) return
  const first = props.instant?.(name) ?? []
  options.value = first
  message.value = 'Searching…'
  timer = setTimeout(async () => {
    try {
      const found = await props.find(name)
      if (request !== latest) return
      options.value = [...first, ...found.filter(f => !first.some(o => o.key === f.key))].slice(0, MAX_OPTIONS)
      message.value = options.value.length ? '' : props.nothing
    }
    catch {
      if (request !== latest) return
      message.value = props.broken
    }
  }, 250)
})

function clear() {
  query.value = ''
}

function choose(option: T | undefined) {
  if (!option) return
  emit('choose', option)
  clear()
}

onUnmounted(() => clearTimeout(timer))
</script>
