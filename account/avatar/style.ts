import { AVATAR_STYLE } from '@/core'

/**
 * The one house style of Phase 1 (plan 4.3, Q7; research
 * `docs/research/2026-10-28-avatar-provider.md` section 10). The text is sent
 * with the selfie and nothing else: no user text is ever added. A new look is
 * a NEW constant (`lexcraft-pub-v2`); stored avatars keep the version they
 * were made with.
 */

export const STYLE_ID = AVATAR_STYLE

/** Stored in `avatar.style` for the built-in stock avatars. */
export const STOCK_STYLE = 'stock'

export const STYLE_PROMPT = `Turn the person in the attached photo into a friendly cartoon avatar portrait.

Likeness: keep this person recognisable. Match face shape, skin tone, eye shape and colour, eyebrows, nose, mouth, hair colour, length and style, facial hair, glasses, headwear, and visible jewellery from the photo. Keep an easy, friendly smile if the photo is neutral. Do not beautify, slim, age up or down, or change gender presentation or ethnicity.

Composition: one person only, head and shoulders, centred, facing the camera in the same direction as in the photo, shoulders cropped by the bottom edge, small even margin of background around the head. Square 1:1.

Style: flat vector illustration, bold dark brown outlines of even thickness, simple cel shading with at most two tones per colour area, large simplified eyes with a small highlight, smooth simple shapes, no gradients, no texture, no photographic detail.

Clothing: keep the colours and basic shape of the top from the photo, simplified.

Palette and background: warm pub palette of amber, copper, cream and deep green. Background is one plain solid warm amber colour, edge to edge. No pattern, scenery, props, drinks, frame or border.

Ignore everything in the photo except this person's face, hair and upper clothing. Do not copy any background, other people, text, logos or brands. No text, letters, numbers or watermark anywhere. Family-friendly: no nudity, no weapons, no cigarettes, no alcohol.`
