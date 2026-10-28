import { createTicketPayload, encodeTicket, ticketExpiresAtMs, type TicketResponse } from '@/core'
import { errorResponse, json } from '../http'
import { profileOf, requireUser, type Route } from './types'

/** `POST /api/account/ticket`: a 60-second signed ticket for the rooms server (plan 3.2). */
export const ticketRoutes: readonly Route[] = [
  {
    method: 'POST',
    path: '/api/account/ticket',
    async handle(args) {
      const user = await requireUser(args)
      if (user instanceof Response) return user
      const { ctx } = args
      if (!ctx.signer) return errorResponse('unavailable', 'Tickets are not configured', 503)
      const profile = profileOf(ctx, user)
      const payload = createTicketPayload(user.userId, profile.avatarId, ctx.now())
      const ticket = await encodeTicket(payload, ctx.signer)
      if (!ticket.ok) {
        ctx.logger('account.ticket.failed', {})
        return errorResponse('internal', 'Ticket could not be issued', 500)
      }
      const body: TicketResponse = { ticket: ticket.value, expiresAt: ticketExpiresAtMs(payload) }
      return json(body)
    },
  },
]
