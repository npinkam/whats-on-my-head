<template>
  <div class="sticky top-0 h-dvh overflow-hidden">
    <canvas
      ref="canvas"
      class="sky-canvas absolute inset-0 h-full w-full"
      tabindex="0"
      :aria-label="view === 'globe' ? 'Globe with every satellite. Click it to drop a pin.' : 'The sky from the ground. Drag to look around.'"
    />
    <div ref="face" class="face" aria-hidden="true">
      <span class="eye" /><span class="eye" /><span class="mouth" />
      <p v-if="quip" class="quip">{{ quip }}</p>
    </div>
    <div ref="labels" class="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true" />
  </div>
</template>

<script setup lang="ts">
import { SkyScene, type View } from '~/scene/SkyScene'

const props = defineProps<{ view: View, quip: string, texts: () => Element[], now: () => number }>()
const emit = defineEmits<{
  pin: [latitude: number, longitude: number]
  pick: [index: number]
  ready: []
  failed: []
}>()

const canvas = ref<HTMLCanvasElement>()
const labels = ref<HTMLElement>()
const face = ref<HTMLElement>()
const scene = shallowRef<SkyScene>()
let resizer: ResizeObserver | undefined

onMounted(async () => {
  try {
    const created = new SkyScene(
      { canvas: canvas.value!, labels: labels.value!, face: face.value!, texts: props.texts },
      { pin: (latitude, longitude) => emit('pin', latitude, longitude), pick: index => emit('pick', index) },
      props.now,
    )
    scene.value = created
    resizer = new ResizeObserver(() => created.resize())
    resizer.observe(canvas.value!)
    await created.load()
    emit('ready')
  }
  catch (error) {
    console.error('Failed to start the 3D scene:', error)
    emit('failed')
  }
})

watch(() => props.view, view => scene.value?.setView(view))

onUnmounted(() => {
  resizer?.disconnect()
  scene.value?.dispose()
})

defineExpose({ scene })
</script>

<style scoped>
.face {
  --r: 0px;
  --gx: 0;
  --gy: 0;
  position: absolute;
  left: 0;
  top: 0;
  width: 0;
  height: 0;
  pointer-events: none;
}

.eye {
  position: absolute;
  width: calc(var(--r) * 0.25);
  height: calc(var(--r) * 0.3);
  top: calc(var(--r) * -0.3 + var(--gy) * var(--r) * 0.03);
  left: calc(var(--r) * -0.32 + var(--gx) * var(--r) * 0.03);
  overflow: hidden;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 0 0 calc(var(--r) * 0.012) #10194f;
  transition: height 90ms, margin-top 90ms;
}

.eye + .eye {
  left: calc(var(--r) * 0.07 + var(--gx) * var(--r) * 0.03);
}

.eye::after {
  content: '';
  position: absolute;
  inset: 26%;
  border-radius: 50%;
  background: radial-gradient(circle at 34% 28%, #fff 0 17%, #10194f 19%);
  transform: translate(calc(var(--gx) * 38%), calc(var(--gy) * 42%));
}

.sleepy .eye::after {
  inset: 34% 26% 14%;
  transform: translate(calc(var(--gx) * 38%), calc(max(var(--gy), 0) * 14%));
}

.sleepy .eye::before {
  content: '';
  position: absolute;
  inset: 0 0 46%;
  z-index: 1;
  background: #33468f;
  border-bottom: calc(var(--r) * 0.014) solid #10194f;
}

.blink .eye {
  height: calc(var(--r) * 0.03);
  margin-top: calc(var(--r) * 0.14);
}

.mouth {
  position: absolute;
  width: calc(var(--r) * 0.2);
  height: calc(var(--r) * 0.1);
  top: calc(var(--r) * 0.08);
  left: calc(var(--r) * -0.1);
  border: calc(var(--r) * 0.022) solid #10194f;
  border-top: 0;
  border-radius: 0 0 99px 99px;
  background: #ff99b8;
}

.sleepy .mouth {
  width: calc(var(--r) * 0.08);
  height: calc(var(--r) * 0.08);
  left: calc(var(--r) * -0.04);
  border: calc(var(--r) * 0.02) solid #10194f;
  border-radius: 50%;
}

.quip {
  position: absolute;
  top: calc(var(--r) * 0.02);
  left: calc(var(--r) * 0.34);
  width: max-content;
  max-width: calc(var(--r) * 0.62);
  border-radius: 18px 18px 18px 4px;
  background: #fff;
  padding: 9px 15px;
  font-size: 17px;
  font-weight: 600;
  line-height: 1.25;
  color: #10194f;
}

@media (max-width: 900px) {
  .quip {
    top: auto;
    bottom: calc(var(--r) * 0.36);
    left: 0;
    max-width: 11rem;
    border-radius: 18px;
    transform: translateX(-50%);
  }
}

@media (max-height: 600px), (max-width: 900px) and (max-height: 700px) {
  .quip {
    display: none;
  }
}
</style>
