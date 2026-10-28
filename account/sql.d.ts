/** Migrations are imported as text so `bun build` embeds them in the bundle. */
declare module '*.sql' {
  const text: string
  export default text
}
