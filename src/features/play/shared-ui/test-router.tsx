import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterContextProvider,
} from '@tanstack/react-router'
import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

/** Test helper: static markup of a tree that holds `Link`s, with the few routes those links point at. */
export function renderWithRouter(element: ReactElement): string {
  const root = createRootRoute()
  const routeTree = root.addChildren(
    ['/', '/rooms', '/new-game'].map((path) => createRoute({ getParentRoute: () => root, path })),
  )
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ['/'] }) })
  return renderToStaticMarkup(<RouterContextProvider router={router}>{element}</RouterContextProvider>)
}
