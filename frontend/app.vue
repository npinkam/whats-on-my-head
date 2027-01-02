<template>
  <div class="h-dvh overflow-y-auto overflow-x-hidden">
    <SkyCanvas ref="canvas" :view="view" :quip="quip" :texts="texts" :now="clock.now" @pin="dropPin" @pick="select" @ready="sceneReady = true" @failed="sceneFailed = true" />
    <Transition leave-active-class="transition-opacity duration-500" leave-to-class="opacity-0">
      <LoadingScreen v-if="loading" :text="loadingText" />
    </Transition>

    <main ref="page" :inert="loading" class="pointer-events-none relative -mt-[100dvh] flex min-h-dvh flex-col p-5 sm:p-8 lg:p-12 short:!p-4 [&_a]:pointer-events-auto [&_button]:pointer-events-auto [&_form]:pointer-events-auto [&_input]:pointer-events-auto [&_label]:pointer-events-auto">
      <p class="text-xl font-semibold short:hidden">What's on my head</p>

      <section v-if="problem" class="mt-6 max-w-lg lg:mt-8 short:!mt-1" role="alert">
        <h1 class="title">{{ problem.title }}</h1>
        <p class="lead">{{ problem.text }}</p>
        <button v-if="problem.retry" class="btn mt-6" @click="catalog.load">Try again</button>
      </section>

      <section v-else-if="selected" class="mt-4 flex max-w-md flex-1 flex-col lg:mt-8 short:!mt-1">
        <h1 class="title">{{ selected.title }}</h1>
        <p class="lead">{{ selected.purpose }}. {{ whereabouts }}</p>
        <dl class="facts mt-5 max-w-sm text-[17px] max-sm:hidden short:hidden">
          <div v-for="[term, value] in facts" :key="term" class="flex h-[2.95rem] items-center justify-between border-t border-white/30">
            <dt>{{ term }}</dt>
            <dd class="font-semibold tabular-nums">{{ value }}</dd>
          </div>
        </dl>
        <div class="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2 short:!mt-2">
          <button v-if="place" class="btn" @click="toggleView">{{ view === 'globe' ? 'Look up' : 'Back to the globe' }}</button>
          <button class="link" @click="select(null)">Show all satellites</button>
        </div>
      </section>

      <section v-else-if="!place" class="mt-6 max-w-lg lg:mt-8 short:!mt-1">
        <h1 class="title">What's on your head right now?</h1>
        <p class="lead">{{ satellites.length.toLocaleString('en') }} satellites are up there. Pick a place, or click the globe.</p>
        <div class="mt-6 max-w-md short:!mt-2">
          <SearchBox label="City" :instant="findBigCities" :find="findPlaces" nothing="No city has that name. Check the spelling, or click the globe." broken="City search isn't answering. Click the globe to drop a pin." @choose="goTo" />
          <div class="mt-1 flex flex-wrap items-center gap-x-6 gap-y-2">
            <button class="btn" @click="locate">Use my location</button>
            <button class="link" @click="goTo(surprisePlace())">Surprise me</button>
          </div>
          <p class="mt-2 min-h-6 text-[15px] font-semibold text-sun" role="status">{{ locationMessage }}</p>
        </div>
      </section>

      <section v-else class="mt-4 flex max-w-lg flex-1 flex-col lg:mt-8 short:!mt-1" :class="view === 'ground' && 'ground'">
        <h1 class="title" aria-live="off">{{ headline }}</h1>
        <p class="lead">{{ view === 'globe' ? stationText : 'Drag to look around. Tap a satellite to meet it.' }}</p>
        <ul v-if="view === 'globe'" class="picks mt-5 max-w-[27rem] max-lg:hidden">
          <li v-for="pick in picks" :key="pick.index" class="h-[3.65rem]">
            <button class="-mx-3 flex w-[calc(100%+1.5rem)] items-baseline justify-between rounded-xl px-3 py-1.5 text-left hover:bg-ink/40" @click="select(pick.index)">
              <span><b class="block text-lg font-semibold leading-tight">{{ pick.title }}</b><span class="text-[15px]">{{ pick.purpose }}</span></span>
              <span class="tabular-nums">{{ pick.distance }}</span>
            </button>
          </li>
        </ul>
        <div class="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2 short:!mt-2">
          <button class="btn" @click="toggleView">{{ view === 'globe' ? 'Look up' : 'Back to the globe' }}</button>
          <button v-if="view === 'globe'" class="link" @click="goTo(surprisePlace(place.title))">Surprise me</button>
          <button class="link" @click="leavePlace">Change place</button>
        </div>
      </section>

      <footer v-if="place && !problem" class="mt-auto grid grid-cols-1 gap-3 pt-5 short:!pt-2 lg:grid-cols-[minmax(0,34rem)_1fr] lg:items-end">
        <div>
          <div class="mb-3 flex gap-2 short:!mb-2 max-sm:overflow-x-auto max-sm:p-0.5 sm:flex-wrap" role="group" aria-label="Comb the hair by what satellites do">
            <button class="chip shrink-0" :aria-pressed="group === null" @click="comb(null)">All</button>
            <button v-for="g in GROUPS" :key="g.id" class="chip shrink-0" :aria-pressed="group === g.id" @click="comb(g.id)">{{ g.label }}</button>
          </div>
          <TimeControl :minutes="minutes" :fast="clock.fast.value" :text="timeText" @minutes="setMinutes" @fast="clock.setFast" />
          <p v-if="staleText" class="mt-2 text-[15px] font-semibold text-sun">{{ staleText }}</p>
        </div>
        <div class="max-lg:hidden lg:ml-auto lg:w-72">
          <SearchBox label="Find a satellite" opens-up :find="findByName" nothing="No satellite has that name." broken="Search failed. Try again." @choose="o => select(o.key)" />
        </div>
      </footer>
    </main>
  </div>
</template>

<script setup lang="ts">
import type SkyCanvas from '~/components/SkyCanvas.vue'
import type { View } from '~/scene/SkyScene'
import { findSatellites, GROUPS, type Group } from '~/utils/catalog'
import { compass, createObserver, EARTH_RADIUS_KM, lookAt, nextPass, PASS_DEG, periodMinutes, setTime, speedKmH, type Observer } from '~/utils/orbit'
import { findBigCities, findPlaces, surprisePlace, type Place } from '~/utils/places'
import { hairstyle, highlights, surveySky, type Batch, type Survey } from '~/utils/survey'

/** Age, in days, above which the page warns that positions can be off. */
const STALE_DAYS = 3
const BATCH_MS = 1000
const PASS_STEP_MS = 60_000
const STATIONS = ['International Space Station', 'Tiangong']

const canvas = ref<InstanceType<typeof SkyCanvas>>()
const page = ref<HTMLElement>()
const clock = useSkyClock()
const catalog = useCatalog(onBatch)
const { status, satellites, ageDays, received } = catalog

const place = ref<Place>()
const observer = shallowRef<Observer>()
const view = ref<View>('globe')
const group = ref<Group | null>(null)
const selectedIndex = ref<number | null>(null)
const batch = shallowRef<Batch>()
const survey = shallowRef<Survey>({ sky: [], above: [] })
const time = ref(Date.now())
const minutes = ref(0)
const sceneReady = ref(false)
const sceneFailed = ref(false)
const locationMessage = ref('')
let timer: ReturnType<typeof setInterval> | undefined

const scene = computed(() => canvas.value?.scene)
const selected = computed(() => selectedIndex.value === null ? undefined : satellites.value[selectedIndex.value])
const km = (value: number) => `${Math.round(value).toLocaleString('en')} km`
const clockTime = (date: Date) => date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZoneName: 'short' })

const problem = computed(() => {
  if (sceneFailed.value) return { title: 'Your browser can\'t draw the globe', text: 'It needs WebGL. Turn on hardware acceleration, or open the page in another browser.', retry: false }
  if (status.value === 'failed') return { title: 'I can\'t find my satellites', text: 'The satellite server isn\'t answering, so there is nothing to show yet.', retry: true }
  return undefined
})
const loading = computed(() => !problem.value && !(sceneReady.value && status.value === 'ready'))
const loadingText = computed(() => {
  if (status.value === 'waiting') return 'The server is still fetching orbits. This can take a minute.'
  return received.value ? `${received.value.toLocaleString('en')} so far` : ''
})

const headline = computed(() => {
  if (!batch.value) return `Counting satellites above ${place.value?.title}`
  const n = survey.value.above.length
  const kind = GROUPS.find(g => g.id === group.value)?.adjective ?? ''
  return `${n || 'No'} ${kind}${n === 1 ? 'satellite is' : 'satellites are'} above ${place.value?.title}`
})
const quip = computed(() => {
  if (!observer.value || !batch.value || problem.value) return ''
  if (selected.value) return selected.value.group === 'crewed' ? 'People live up there!' : 'Oh, that one!'
  return hairstyle(survey.value.above.length)
})
const picks = computed(() => highlights(survey.value, satellites.value, 4).map((s) => {
  const { title, purpose } = satellites.value[s.index]!
  return { index: s.index, title, purpose, distance: km(s.rangeKm) }
}))

/** Minute of scene time, which limits the pass search to one run a minute. */
const passKey = computed(() => Math.floor(time.value / PASS_STEP_MS))
const station = computed(() => {
  if (!observer.value || passKey.value === 0) return undefined
  const from = new Date(passKey.value * PASS_STEP_MS)
  const stations = satellites.value.filter(s => STATIONS.includes(s.family))
  const passes = stations.flatMap((satellite) => {
    const look = lookAt(satellite.record, observer.value!, from)
    if (look && look.elevation >= PASS_DEG) return [{ satellite, start: from, azimuth: look.azimuth, over: true }]
    const pass = nextPass(satellite.record, observer.value!, from)
    return pass ? [{ satellite, ...pass, over: false }] : []
  })
  return passes.sort((a, b) => a.start.getTime() - b.start.getTime())[0]
})
const stationText = computed(() => {
  if (!station.value) return 'No space station comes over in the next 24 hours.'
  const { satellite, start, azimuth, over } = station.value
  const name = satellite.family === 'Tiangong' ? 'Chinese space station' : 'International Space Station'
  if (over) return `The ${name} is over you now, in the ${compass(azimuth)}!`
  return `The ${name} comes over at ${clockTime(start)}, from the ${compass(azimuth)}.`
})

const selectedLook = computed(() => selected.value && observer.value ? lookAt(selected.value.record, observer.value, new Date(time.value)) : null)
const whereabouts = computed(() => {
  const look = selectedLook.value
  if (!look) return ''
  if (look.elevation < 0) return 'It is on the other side of Earth or below your horizon.'
  return `It is ${km(look.rangeKm)} from you, ${look.elevation > 78 ? 'straight up' : `in the ${compass(look.azimuth)}`}.`
})
const nextEvent = computed<[string, string] | null>(() => {
  if (!selected.value || !observer.value || !selectedLook.value) return null
  const from = new Date(passKey.value * PASS_STEP_MS)
  const up = selectedLook.value.elevation > 0
  const date = up ? setTime(selected.value.record, observer.value, new Date(time.value)) : nextPass(selected.value.record, observer.value, from)?.start
  if (up) return ['Leaves your sky', date ? clockTime(date) : 'Not today']
  return ['Next over you', date ? clockTime(date) : 'Not today']
})
const facts = computed(() => {
  const s = selected.value
  if (!s || !batch.value) return []
  const [x, y, z] = batch.value.positions.subarray(selectedIndex.value! * 3) as unknown as [number, number, number]
  const radius = Math.hypot(x, y, z)
  if (radius === 0) return []
  const period = periodMinutes(s.record)
  const rows: [string, string][] = [
    ['Height', km(radius - EARTH_RADIUS_KM)],
    ['Speed', `${(Math.round(speedKmH(radius, s.record) / 100) * 100).toLocaleString('en')} km/h`],
    ['One trip round Earth', period > 120 ? `${(period / 60).toFixed(1)} hours` : `${Math.round(period)} min`],
  ]
  return nextEvent.value ? [...rows, nextEvent.value] : rows
})

const timeText = computed(() => {
  const date = new Date(time.value)
  return minutes.value < 1 ? `Now, ${clockTime(date)}` : `${date.toLocaleDateString('en-GB', { weekday: 'short' })}, ${clockTime(date)}`
})
const staleText = computed(() => ageDays.value > STALE_DAYS ? `These orbits are ${Math.round(ageDays.value)} days old, so positions can be off.` : '')

const texts = () => [...page.value!.querySelectorAll('section > *, footer > div')]

const findByName = (query: string) => findSatellites(satellites.value, query).map(s => ({ key: satellites.value.indexOf(s), title: s.title, detail: s.purpose }))

function onBatch(next: Batch) {
  batch.value = next
  time.value = next.time
  minutes.value = Math.round(clock.minutesAhead())
  if (clock.fast.value && clock.minutesAhead() >= LOOKAHEAD_MINUTES) clock.setFast(false)
  scene.value?.setBatch(next)
  look()
  if (clock.fast.value) catalog.propagateAt(clock.now())
}

function look() {
  if (!batch.value || !observer.value) return
  survey.value = surveySky(satellites.value, batch.value, observer.value, group.value)
  scene.value?.setSurvey(survey.value, highlights(survey.value, satellites.value, 14), group.value)
}

function goTo(next: Place) {
  place.value = next
  locationMessage.value = ''
  observer.value = createObserver(next.latitude, next.longitude)
  scene.value?.setObserver(observer.value)
  select(null)
  look()
}

const dropPin = (latitude: number, longitude: number) => goTo({ key: 'pin', title: 'your pin', detail: '', latitude, longitude })

function locate() {
  locationMessage.value = 'Asking your browser where you are.'
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => goTo({ key: 'me', title: 'you', detail: '', latitude: coords.latitude, longitude: coords.longitude }),
    () => { locationMessage.value = 'Your browser didn\'t share your location. Type a city or click the globe.' },
  )
}

function leavePlace() {
  view.value = 'globe'
  place.value = undefined
  select(null)
}

function select(index: number | null) {
  selectedIndex.value = index
  scene.value?.select(index)
}

function toggleView() {
  view.value = view.value === 'globe' ? 'ground' : 'globe'
  if (view.value === 'ground') nextTick(() => scene.value?.select(selectedIndex.value))
}

function comb(next: Group | null) {
  group.value = next
  look()
}

function setMinutes(next: number) {
  clock.setMinutes(next)
  minutes.value = next
  catalog.propagateAt(clock.now())
}

watch(clock.fast, on => on && catalog.propagateAt(clock.now()))
watch([scene, satellites], () => {
  if (!scene.value || !satellites.value.length) return
  scene.value.setCatalog(satellites.value)
  if (batch.value) scene.value.setBatch(batch.value)
  look()
})
watch(status, s => s === 'ready' && catalog.propagateAt(clock.now()), { flush: 'post' })

onMounted(() => {
  catalog.load()
  timer = setInterval(() => catalog.propagateAt(clock.now()), BATCH_MS)
})
onUnmounted(() => clearInterval(timer))
</script>

<style scoped>
.title {
  text-wrap: balance;
  overflow-wrap: anywhere;
  font-size: min(clamp(2.1rem, 4.6vw, 4.4rem), max(1.6rem, 7.5dvh));
  font-weight: 600;
  line-height: 1;
  letter-spacing: -0.025em;
  font-variant-numeric: tabular-nums;
}

.lead {
  margin-top: 0.9rem;
  min-height: 2.8em;
  font-size: clamp(1.05rem, 1.4vw, 1.25rem);
  line-height: 1.4;
}

.ground .title {
  font-size: min(clamp(1.8rem, 3vw, 2.8rem), max(1.6rem, 7.5dvh));
}

/* Lists that take the free height and show only the rows that fit. */
.picks,
.facts {
  flex: 1 1 0;
  container-type: size;
}

.picks {
  max-height: 14.6rem;
}

.facts {
  max-height: 11.8rem;
}

@container (max-height: 14.5rem) { .picks > :nth-child(4) { display: none; } }
@container (max-height: 10.9rem) { .picks > :nth-child(3) { display: none; } }
@container (max-height: 7.2rem) { .picks > :nth-child(2) { display: none; } }
@container (max-height: 3.6rem) { .picks > :nth-child(1) { display: none; } }

@container (max-height: 11.7rem) { .facts > :nth-child(4) { display: none; } }
@container (max-height: 8.8rem) { .facts > :nth-child(3) { display: none; } }
@container (max-height: 5.8rem) { .facts > :nth-child(2) { display: none; } }
@container (max-height: 2.9rem) { .facts > :nth-child(1) { display: none; } }

@media (max-height: 500px) {
  .title,
  .lead {
    pointer-events: auto;
  }

  .lead {
    margin-top: 0.4rem;
    min-height: 0;
  }
}
</style>
