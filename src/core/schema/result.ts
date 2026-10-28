/** Parser result: user input never throws, it returns `{ ok: false, error }`. */
export type Result<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: string }

export const okResult = <T>(value: T): Result<T> => ({ ok: true, value })
export const errResult = (error: string): { readonly ok: false; readonly error: string } => ({ ok: false, error })
