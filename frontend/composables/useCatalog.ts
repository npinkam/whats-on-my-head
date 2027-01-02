import { catalogAgeDays, toSatellite, type CatalogRow, type Satellite } from '~/utils/catalog'
import type { Batch } from '~/utils/survey'
import type { PropagateRequest } from '~/workers/propagate'

/** State of the catalog, where `waiting` means that the server answered with an empty one. */
export type CatalogStatus = 'loading' | 'waiting' | 'failed' | 'ready'

const RETRY_MS = 5000
const ROW_KEY = '"tle_line1"'

/** Loads the catalog and passes the position of each satellite to `onBatch`. */
export function useCatalog(onBatch: (batch: Batch) => void) {
  const { catalogUrl } = useRuntimeConfig().public
  const status = ref<CatalogStatus>('loading')
  const satellites = shallowRef<Satellite[]>([])
  const ageDays = ref(0)
  const received = ref(0)
  let worker: Worker | null = null
  let busy = false
  let queued: number | null = null
  let retry: ReturnType<typeof setTimeout> | undefined

  const send = (request: PropagateRequest) => worker?.postMessage(request)

  /** Requests the positions at `time`. While the worker is busy, only the latest request waits. */
  function propagateAt(time: number) {
    if (status.value !== 'ready') return
    if (busy) {
      queued = time
      return
    }
    busy = true
    send({ time })
  }

  /** Reads the body of `response` and counts its satellites in `received` while they arrive. */
  async function read(response: Response) {
    const reader = response.body!.getReader()
    const decoder = new TextDecoder()
    let text = ''
    let searched = 0
    received.value = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return text
      text += decoder.decode(value, { stream: true })
      for (let at = text.indexOf(ROW_KEY, searched); at >= 0; at = text.indexOf(ROW_KEY, searched)) {
        received.value++
        searched = at + ROW_KEY.length
      }
    }
  }

  async function load() {
    clearTimeout(retry)
    status.value = 'loading'
    try {
      const response = await fetch(catalogUrl)
      if (!response.ok) throw new Error(`The server answered ${response.status}`)
      const rows: CatalogRow[] = JSON.parse(await read(response)).satellites
      if (rows.length === 0) {
        status.value = 'waiting'
        retry = setTimeout(load, RETRY_MS)
        return
      }
      const usable = rows.flatMap((row) => {
        const satellite = toSatellite(row)
        return satellite ? [{ row, satellite }] : []
      })
      satellites.value = usable.map(u => u.satellite)
      ageDays.value = catalogAgeDays(satellites.value, new Date())
      worker = new Worker(new URL('../workers/propagate.ts', import.meta.url), { type: 'module' })
      worker.onmessage = ({ data }: MessageEvent<Batch>) => {
        busy = false
        onBatch(data)
        if (queued !== null) {
          const time = queued
          queued = null
          propagateAt(time)
        }
      }
      send({ lines: usable.map(({ row }) => [row.tle_line1, row.tle_line2]) })
      status.value = 'ready'
    }
    catch (error) {
      console.error('Failed to load the satellite catalog:', error)
      status.value = 'failed'
    }
  }

  onUnmounted(() => {
    clearTimeout(retry)
    worker?.terminate()
  })

  return { status, satellites, ageDays, received, load, propagateAt }
}
