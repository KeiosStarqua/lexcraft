import { z } from 'zod'
import { MAX_SHARE_PAYLOAD_LENGTH } from '@/core'

/** /new-game may carry a custom board (from the board editor) as a share payload. */
export const newGameSearchSchema = z.object({
  board: z.string().max(MAX_SHARE_PAYLOAD_LENGTH).optional(),
})
