import { queryOptions } from '@tanstack/react-query'
import type { PackId } from '@/core'
import type { AnyPackUi } from './pack-ui'

/**
 * Pack id -> lazy import of `./packs/<id>`, so a game only downloads the UI of
 * the pack it plays. Each pack folder exports `packUi`. Unit A wires all
 * three ids; adding a pack only adds a line here and a `PackId`.
 */
const LOADERS: Readonly<Record<PackId, () => Promise<{ packUi: AnyPackUi }>>> = {
  lexcraft: () => import('./packs/lexcraft'),
  crossword: () => import('./packs/crossword'),
  'scrabble-like': () => import('./packs/scrabble-like'),
}

export async function loadPackUi(id: PackId): Promise<AnyPackUi> {
  return (await LOADERS[id]()).packUi
}

/** Query options for a pack's UI; the `/play` loader warms it and the page suspends on it. */
export function packUiQueryOptions(id: PackId) {
  return queryOptions({
    queryKey: ['pack-ui', id],
    queryFn: () => loadPackUi(id),
    staleTime: Infinity,
    gcTime: Infinity,
  })
}
