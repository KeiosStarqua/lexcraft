import { describe, expect, test } from 'bun:test'
import { getRulePack, listRulePacks, PACK_IDS, type PackId } from '@/core'
import { applyMode, defaultPresetId, defaultSetupValues, setupSchema, type SetupValues } from './setup-schema'

const issuePaths = (values: SetupValues): string[] => {
  const result = setupSchema.safeParse(values)
  return result.success ? [] : result.error.issues.map((issue) => issue.path.join('.'))
}

/** A mode's presets, as a test double for the stub packs that have none yet. */
const presetsOf = (mode: PackId) => getRulePack(mode).capabilities.boardPresets

describe('defaults per mode', () => {
  test('lexcraft: one player, English, 15×15 plain board', () => {
    expect(defaultSetupValues()).toMatchObject({
      mode: 'lexcraft',
      playerCount: 1,
      languages: ['en'],
      width: 15,
      height: 15,
      presetId: null,
    })
    expect(defaultSetupValues().playerNames).toHaveLength(4)
  })

  test.each(PACK_IDS)('the default values of %s pass the schema unless it has no preset to choose', (mode) => {
    const caps = getRulePack(mode).capabilities
    const paths = issuePaths(defaultSetupValues(mode))
    if (caps.board === 'preset-only' && caps.boardPresets.length === 0) expect(paths).toEqual(['presetId'])
    else expect(paths).toEqual([])
  })
})

describe('player range comes from the pack', () => {
  test.each(PACK_IDS)('%s accepts exactly its range', (mode) => {
    const { min, max } = getRulePack(mode).capabilities.players
    for (let count = 1; count <= 4; count += 1) {
      const paths = issuePaths({ ...defaultSetupValues(mode), playerCount: count })
      expect(paths.includes('playerCount')).toBe(count < min || count > max)
    }
  })

  test('crossword is solo, the rack games take 1–4', () => {
    expect(getRulePack('crossword').capabilities.players).toEqual({ min: 1, max: 1 })
    expect(getRulePack('lexcraft').capabilities.players).toEqual({ min: 1, max: 4 })
    expect(getRulePack('scrabble-like').capabilities.players).toEqual({ min: 1, max: 4 })
  })

  test('rejects 0 and 5 players in every mode', () => {
    for (const mode of PACK_IDS) {
      expect(issuePaths({ ...defaultSetupValues(mode), playerCount: 0 })).toContain('playerCount')
      expect(issuePaths({ ...defaultSetupValues(mode), playerCount: 5 })).toContain('playerCount')
    }
  })
})

describe('languages', () => {
  test('player-chosen modes need at least one language', () => {
    for (const pack of listRulePacks().filter((p) => p.capabilities.languages === 'player-chosen')) {
      expect(issuePaths({ ...defaultSetupValues(pack.id), languages: [] })).toContain('languages')
      expect(issuePaths({ ...defaultSetupValues(pack.id), languages: ['en', 'vi'] })).not.toContain('languages')
    }
  })

  test('puzzle-defined modes ignore the language field', () => {
    for (const pack of listRulePacks().filter((p) => p.capabilities.languages === 'puzzle-defined')) {
      expect(issuePaths({ ...defaultSetupValues(pack.id), languages: [] })).not.toContain('languages')
    }
  })
})

describe('board', () => {
  test('size must be 5 to 25 in every mode', () => {
    for (const mode of PACK_IDS) {
      expect(issuePaths({ ...defaultSetupValues(mode), width: 4 })).toContain('width')
      expect(issuePaths({ ...defaultSetupValues(mode), height: 26 })).toContain('height')
      expect(issuePaths({ ...defaultSetupValues(mode), width: 5, height: 25 })).not.toContain('width')
    }
  })

  test('an editable mode accepts a plain board (null) and rejects an unknown preset', () => {
    expect(issuePaths({ ...defaultSetupValues('lexcraft'), presetId: null })).toEqual([])
    expect(issuePaths({ ...defaultSetupValues('lexcraft'), presetId: 'nope' })).toEqual(['presetId'])
  })

  test('a preset-only mode needs one of its presets', () => {
    const values = { ...defaultSetupValues('crossword'), presetId: null }
    expect(issuePaths(values)).toEqual(['presetId'])
    expect(issuePaths({ ...values, presetId: 'not-a-puzzle' })).toEqual(['presetId'])
    for (const preset of presetsOf('crossword')) {
      expect(issuePaths({ ...values, presetId: preset.id })).toEqual([])
    }
  })

  test('unknown modes and wrong name list length are rejected', () => {
    expect(issuePaths({ ...defaultSetupValues(), mode: 'chess' as PackId })).toContain('mode')
    expect(issuePaths({ ...defaultSetupValues(), playerNames: ['a'] })).toContain('playerNames')
    expect(issuePaths({ ...defaultSetupValues(), playerNames: ['x'.repeat(25), '', '', ''] })).toContain('playerNames.0')
  })
})

describe('changing the mode', () => {
  test('clamps players to the new range and keeps names and languages', () => {
    const four = { ...defaultSetupValues('lexcraft'), playerCount: 4, languages: ['vi'], playerNames: ['A', 'B', 'C', 'D'] }
    const crossword = applyMode(four, 'crossword')
    expect(crossword).toMatchObject({ mode: 'crossword', playerCount: 1, languages: ['vi'], playerNames: ['A', 'B', 'C', 'D'] })
    const back = applyMode(crossword, 'scrabble-like')
    expect(back.mode).toBe('scrabble-like')
    expect(back.playerCount).toBe(1)
  })

  test('fills a language when none is set, and resets the preset to the mode default', () => {
    const values = { ...defaultSetupValues('lexcraft'), languages: [], presetId: 'stale' }
    const next = applyMode(values, 'lexcraft')
    expect(next.languages).toEqual(['en'])
    expect(next.presetId).toBeNull()
  })

  test('applying every mode to every other keeps the values valid for the new mode', () => {
    for (const from of PACK_IDS) {
      for (const to of PACK_IDS) {
        const moved = applyMode({ ...defaultSetupValues(from), playerCount: 4 }, to)
        expect(issuePaths(moved).filter((path) => path !== 'presetId')).toEqual([])
      }
    }
  })
})

describe('defaultPresetId', () => {
  const caps = {
    ...getRulePack('crossword').capabilities,
    boardPresets: [
      { id: 'a', label: 'A' },
      { id: 'b', label: 'B' },
    ],
  }

  test('prefers a valid preselection, else the first preset, else null', () => {
    expect(defaultPresetId(caps, 'b')).toBe('b')
    expect(defaultPresetId(caps, 'zzz')).toBe('a')
    expect(defaultPresetId(caps)).toBe('a')
    expect(defaultPresetId({ ...caps, boardPresets: [] }, 'a')).toBeNull()
  })
})
