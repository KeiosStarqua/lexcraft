import { describe, expect, test } from 'bun:test'
import {
  errorMessage,
  MAX_FRAME_BYTES,
  parseClientMessage,
  serialize,
  utf8ByteLength,
  type AvatarId,
  type ClientMessage,
  type RoomView,
  type ServerMessage,
} from '@/core'

const AVATAR = 'AAAAAAAAAAAAAAAAAAAAAA' as AvatarId

const view: RoomView = {
  v: 1,
  code: 'ABCD',
  venue: 'beer-house',
  table: 'T07',
  status: 'lobby',
  closedReason: null,
  version: 2,
  mySeat: 0,
  host: 0,
  config: { maxPlayers: 2, languages: ['vi'] },
  players: [
    { seat: 0, nickname: 'An', avatar: null, connected: true, disconnectedAt: null, score: null },
    { seat: 1, nickname: 'Bình', avatar: AVATAR, connected: false, disconnectedAt: 1700000000000, score: null },
  ],
  game: null,
  myRack: [],
}

const VIEW_JSON =
  '{"v":1,"code":"ABCD","venue":"beer-house","table":"T07","status":"lobby","closedReason":null,"version":2,"mySeat":0,"host":0,"config":{"maxPlayers":2,"languages":["vi"]},"players":[{"seat":0,"nickname":"An","avatar":null,"connected":true,"disconnectedAt":null,"score":null},{"seat":1,"nickname":"Bình","avatar":"AAAAAAAAAAAAAAAAAAAAAA","connected":false,"disconnectedAt":1700000000000,"score":null}],"game":null,"myRack":[]}'

describe('protocol golden JSON', () => {
  const client: [string, ClientMessage, string][] = [
    ['join', { type: 'join', nickname: 'An' }, '{"type":"join","nickname":"An"}'],
    ['join with token', { type: 'join', nickname: 'An', token: 'abc123' }, '{"type":"join","nickname":"An","token":"abc123"}'],
    [
      'join with ticket',
      { type: 'join', nickname: 'An', ticket: 'v1.e30.sig' },
      '{"type":"join","nickname":"An","ticket":"v1.e30.sig"}',
    ],
    [
      'join with a guest avatar id',
      { type: 'join', nickname: 'An', avatarId: AVATAR },
      '{"type":"join","nickname":"An","avatarId":"AAAAAAAAAAAAAAAAAAAAAA"}',
    ],
    [
      'rejoin with token, ticket and avatar id',
      { type: 'join', nickname: 'An', token: 'abc123', ticket: 'v1.e30.sig', avatarId: AVATAR },
      '{"type":"join","nickname":"An","token":"abc123","ticket":"v1.e30.sig","avatarId":"AAAAAAAAAAAAAAAAAAAAAA"}',
    ],
    ['start', { type: 'start' }, '{"type":"start"}'],
    [
      'place',
      { type: 'place', placements: [{ x: 7, y: 7, letter: 'C' }, { x: 8, y: 7, letter: 'A' }], base: 3 },
      '{"type":"place","placements":[{"x":7,"y":7,"letter":"C"},{"x":8,"y":7,"letter":"A"}],"base":3}',
    ],
    ['exchange', { type: 'exchange', letters: ['Q', 'Z'], base: 4 }, '{"type":"exchange","letters":["Q","Z"],"base":4}'],
    ['pass', { type: 'pass', base: 5 }, '{"type":"pass","base":5}'],
    ['leave', { type: 'leave' }, '{"type":"leave"}'],
    ['end', { type: 'end' }, '{"type":"end"}'],
    ['ping', { type: 'ping' }, '{"type":"ping"}'],
  ]

  test.each(client)('client %s serializes to the pinned JSON and parses back', (_name, message, json) => {
    expect(serialize(message)).toBe(json)
    expect(parseClientMessage(json)).toEqual({ ok: true, message })
  })

  const server: [string, ServerMessage, string][] = [
    ['joined', { type: 'joined', token: 'tok123', view }, `{"type":"joined","token":"tok123","view":${VIEW_JSON}}`],
    ['view', { type: 'view', view }, `{"type":"view","view":${VIEW_JSON}}`],
    [
      'error',
      { type: 'error', code: 'not-your-turn', message: "It's not your turn" },
      '{"type":"error","code":"not-your-turn","message":"It\'s not your turn"}',
    ],
    [
      'error with words',
      errorMessage({ code: 'invalid-word', message: 'Not a word', words: ['QZ'] }),
      '{"type":"error","code":"invalid-word","message":"Not a word","words":["QZ"]}',
    ],
    ['pong', { type: 'pong' }, '{"type":"pong"}'],
  ]

  test.each(server)('server %s serializes to the pinned JSON', (_name, message, json) => {
    expect(serialize(message)).toBe(json)
  })
})

describe('parseClientMessage', () => {
  const rejected = (frame: unknown) => {
    const result = parseClientMessage(frame)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.code).toBe('invalid-message')
    return result
  }

  test('drops unknown fields', () => {
    expect(parseClientMessage('{"type":"pass","base":1,"admin":true}')).toEqual({
      ok: true,
      message: { type: 'pass', base: 1 },
    })
  })

  test('old v1 joins (no ticket, no avatar id) still parse unchanged', () => {
    expect(parseClientMessage('{"type":"join","nickname":"An"}')).toEqual({ ok: true, message: { type: 'join', nickname: 'An' } })
    expect(parseClientMessage('{"type":"join","nickname":"An","token":"abc123"}')).toEqual({
      ok: true,
      message: { type: 'join', nickname: 'An', token: 'abc123' },
    })
  })

  test('a malformed avatar id is dropped, not fatal (a stale value must not stop a guest)', () => {
    for (const avatarId of ['short', 5, null, 'A'.repeat(22) + '!', 'AAAAAAAAAAAAAAAAAAAAAB']) {
      expect(parseClientMessage(JSON.stringify({ type: 'join', nickname: 'An', avatarId }))).toEqual({
        ok: true,
        message: { type: 'join', nickname: 'An' },
      })
    }
  })

  test('a ticket of any shape up to the size limit reaches the verifier; ticket-invalid is the server\'s answer', () => {
    expect(parseClientMessage(JSON.stringify({ type: 'join', nickname: 'An', ticket: 'not.a.ticket' }))).toEqual({
      ok: true,
      message: { type: 'join', nickname: 'An', ticket: 'not.a.ticket' },
    })
    expect(
      serialize(errorMessage({ code: 'ticket-invalid', message: 'x' })),
    ).toBe('{"type":"error","code":"ticket-invalid","message":"x"}')
  })

  test.each([
    ['not JSON', '{nope'],
    ['empty', ''],
    ['an array', '[]'],
    ['null', 'null'],
    ['a number', '5'],
    ['a string', '"join"'],
    ['unknown type', '{"type":"explode"}'],
    ['no type', '{"nickname":"An"}'],
    ['type of the wrong kind', '{"type":1}'],
    ['join without nickname', '{"type":"join"}'],
    ['join with numeric nickname', '{"type":"join","nickname":5}'],
    ['join with huge nickname', `{"type":"join","nickname":"${'a'.repeat(65)}"}`],
    ['join with a bad token', '{"type":"join","nickname":"An","token":"has space"}'],
    ['join with a numeric ticket', '{"type":"join","nickname":"An","ticket":5}'],
    ['join with an empty ticket', '{"type":"join","nickname":"An","ticket":""}'],
    ['join with an oversized ticket', `{"type":"join","nickname":"An","ticket":"${'t'.repeat(513)}"}`],
    ['join with a numeric token', '{"type":"join","nickname":"An","token":7}'],
    ['pass without base', '{"type":"pass"}'],
    ['pass with negative base', '{"type":"pass","base":-1}'],
    ['pass with fractional base', '{"type":"pass","base":1.5}'],
    ['pass with string base', '{"type":"pass","base":"1"}'],
    ['place without placements', '{"type":"place","base":1}'],
    ['place with none', '{"type":"place","placements":[],"base":1}'],
    ['place with too many', `{"type":"place","base":1,"placements":${JSON.stringify(Array.from({ length: 26 }, () => ({ x: 0, y: 0, letter: 'A' })))}}`],
    ['place with out-of-range x', '{"type":"place","base":1,"placements":[{"x":25,"y":0,"letter":"A"}]}'],
    ['place with negative y', '{"type":"place","base":1,"placements":[{"x":0,"y":-1,"letter":"A"}]}'],
    ['place with fractional x', '{"type":"place","base":1,"placements":[{"x":0.5,"y":0,"letter":"A"}]}'],
    ['place with empty letter', '{"type":"place","base":1,"placements":[{"x":0,"y":0,"letter":""}]}'],
    ['place with long letter', '{"type":"place","base":1,"placements":[{"x":0,"y":0,"letter":"ABCDE"}]}'],
    ['place with a non-object cell', '{"type":"place","base":1,"placements":[3]}'],
    ['exchange with no letters', '{"type":"exchange","letters":[],"base":1}'],
    ['exchange with 8 letters', '{"type":"exchange","letters":["A","B","C","D","E","F","G","H"],"base":1}'],
    ['exchange with a number', '{"type":"exchange","letters":[1],"base":1}'],
  ])('rejects %s without throwing', (_name, frame) => {
    rejected(frame)
  })

  test('rejects non-text frames', () => {
    rejected(undefined)
    rejected(null)
    rejected(42)
    rejected({ type: 'ping' })
    rejected(new Uint8Array([1, 2, 3]))
  })

  test('rejects frames over 8 KB measured in bytes, accepts one at the limit', () => {
    const pad = (bytes: number) => `{"type":"join","nickname":"An","x":"${'a'.repeat(bytes)}"}`
    const overhead = utf8ByteLength(pad(0))
    expect(utf8ByteLength(pad(MAX_FRAME_BYTES - overhead))).toBe(MAX_FRAME_BYTES)
    expect(parseClientMessage(pad(MAX_FRAME_BYTES - overhead)).ok).toBe(true)
    expect(rejected(pad(MAX_FRAME_BYTES - overhead + 1)).ok).toBe(false)
    // Multibyte characters count as bytes: 3000 x 3 bytes > 8192.
    const wide = `{"type":"join","nickname":"An","x":"${'€'.repeat(3000)}"}`
    expect(wide.length).toBeLessThan(MAX_FRAME_BYTES)
    rejected(wide)
  })

  test('utf8ByteLength counts 1 to 4 byte characters', () => {
    expect(utf8ByteLength('a')).toBe(1)
    expect(utf8ByteLength('é')).toBe(2)
    expect(utf8ByteLength('€')).toBe(3)
    expect(utf8ByteLength('😀')).toBe(4)
  })

  test('accepts Vietnamese letters and a full-row placement', () => {
    const placements = Array.from({ length: 25 }, (_, x) => ({ x, y: 0, letter: 'Ạ' }))
    const frame = serialize({ type: 'place', placements, base: 0 })
    expect(parseClientMessage(frame)).toEqual({ ok: true, message: { type: 'place', placements, base: 0 } })
  })
})
