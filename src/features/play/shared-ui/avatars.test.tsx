import { describe, expect, test } from 'bun:test'
import { createAvatarId } from '@/core'
import { GameOverPanel as LexcraftGameOverPanel } from '../packs/lexcraft/turn-screens'
import { ScoreBar as LexcraftScoreBar } from '../packs/lexcraft/hud'
import { GameOverPanel } from './turn-screens'
import { ScoreBar } from './score-bar'
import { renderWithRouter } from './test-router'

const id = createAvatarId(new Uint8Array(16).fill(9))
const players = [
  { id: 0, name: 'Ann Lee', score: 12 },
  { id: 1, name: 'Binh', score: 7 },
]
const bar = (avatars?: readonly (typeof id | null)[]) =>
  renderWithRouter(
    <ScoreBar players={players} currentPlayerIndex={0} finished={false} winners={[]} avatars={avatars} />,
  )

describe('ScoreBar avatars', () => {
  test('without the prop (local play) no avatar is drawn', () => {
    const html = bar()
    expect(html).not.toContain('rounded-full bg-secondary')
    expect(html).not.toContain('<img')
    expect(html).not.toContain('aspect-square')
  })
  test('one seat with an avatar and one without: image for the first, initials for the second', () => {
    const html = bar([id, null])
    expect(html.match(/<img/g)).toHaveLength(1)
    expect(html).toContain(`/api/account/avatar/${id}.webp`)
    expect(html).toContain('>B<')
    // Both are 1:1 at a fixed size and hidden from assistive tech (the name is beside them).
    expect(html.match(/width:28px;height:28px/g)).toHaveLength(2)
    expect(html.match(/aria-hidden="true"/g)?.length).toBeGreaterThanOrEqual(2)
    expect(html).toContain('loading="lazy"')
  })
  test('a short list falls back to initials instead of throwing', () => {
    const html = bar([id])
    expect(html.match(/<img/g)).toHaveLength(1)
    expect(html).toContain('>B<')
  })
  test('names stay truncatable so a 390 px bar wraps instead of overflowing', () => {
    const html = bar([id, null])
    expect(html).toContain('flex-wrap')
    expect(html).toContain('max-w-28 truncate')
    expect(html).toContain('shrink-0')
  })
})

describe('GameOverPanel avatars', () => {
  const over = (winners: number[], avatars?: readonly (typeof id | null)[]) =>
    renderWithRouter(<GameOverPanel players={players} winners={winners} avatars={avatars} />)

  test('without the prop the panel is the plain headline', () => {
    const html = over([0])
    expect(html).toContain('Game over. Ann Lee wins!')
    expect(html).not.toContain('Winners')
    expect(html).not.toContain('<img')
  })
  test('the winner shows the avatar, a winner without one shows initials', () => {
    expect(over([0], [id, null])).toContain(`/api/account/avatar/${id}.webp`)
    const plain = over([1], [id, null])
    expect(plain).not.toContain('<img')
    expect(plain).toContain('>B<')
  })
  test('a tie shows both winners in seat order', () => {
    const html = over([0, 1], [id, null])
    expect(html).toContain('It is a tie!')
    expect(html.match(/width:40px;height:40px/g)).toHaveLength(2)
  })
})

describe('Lexcraft wrappers (local /play)', () => {
  const game = {
    players,
    currentPlayerIndex: 0,
    status: 'finished',
    winners: [0],
    bag: [],
  } as never

  test('without avatars they draw none, as before', () => {
    const html = renderWithRouter(
      <>
        <LexcraftScoreBar game={game} />
        <LexcraftGameOverPanel game={game} />
      </>,
    )
    expect(html).not.toContain('aspect-square')
    expect(html).not.toContain('<img')
    expect(html).toContain('Game over. Ann Lee wins!')
  })
  test('with avatars they pass them through', () => {
    const html = renderWithRouter(
      <>
        <LexcraftScoreBar game={game} avatars={[id, null]} />
        <LexcraftGameOverPanel game={game} avatars={[id, null]} />
      </>,
    )
    expect(html.match(/<img/g)).toHaveLength(2)
  })
})
