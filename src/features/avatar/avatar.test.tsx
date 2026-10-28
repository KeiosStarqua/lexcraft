import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { createAvatarId } from '@/core'
import { Avatar } from './avatar'

const id = createAvatarId(new Uint8Array(16).fill(4))

describe('Avatar', () => {
  test('is an image named after the nickname by default', () => {
    const html = renderToStaticMarkup(<Avatar avatarId={null} nickname="Minh Anh" />)
    expect(html).toContain('role="img"')
    expect(html).toContain('aria-label="Minh Anh"')
    expect(html).toContain('MA')
  })
  test('is hidden from assistive tech when decorative (the nickname is beside it)', () => {
    const html = renderToStaticMarkup(<Avatar avatarId={null} nickname="Minh" decorative />)
    expect(html).toContain('aria-hidden="true"')
    expect(html).not.toContain('aria-label')
  })
  test('stays 1:1 at every size, with fixed dimensions on the image', () => {
    for (const size of [24, 32, 56, 96, 160]) {
      const html = renderToStaticMarkup(<Avatar avatarId={id} nickname="Lan" size={size} />)
      expect(html).toContain(`width:${size}px;height:${size}px`)
      expect(html).toContain('aspect-square')
      expect(html).toContain('rounded-full')
      expect(html).toContain(`width="${size}"`)
      expect(html).toContain(`height="${size}"`)
      expect(html).toContain(`/api/account/avatar/${id}.webp`)
    }
  })
  test('without an avatar id it shows initials and no image', () => {
    const html = renderToStaticMarkup(<Avatar avatarId={null} nickname="lan" />)
    expect(html).not.toContain('<img')
    expect(html).toContain('>L<')
  })
  test('the image loads lazily and decodes off the main thread', () => {
    const html = renderToStaticMarkup(<Avatar avatarId={id} nickname="Lan" />)
    expect(html).toContain('loading="lazy"')
    expect(html).toContain('decoding="async"')
  })
})
