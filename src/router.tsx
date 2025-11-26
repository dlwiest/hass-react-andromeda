import { createRouter, createRoute, createRootRoute } from '@tanstack/react-router'
import { createHashHistory } from '@tanstack/history'
import App from './App'
import { Overview } from './pages/Overview'
import { FloorPlan } from './pages/FloorPlan'
import { Cameras } from './pages/Cameras'
import { ShoppingList } from './pages/ShoppingList'
import { Batteries } from './pages/Batteries'
import { Alerts } from './pages/Alerts'

// Create hash history for iOS PWA compatibility
const hashHistory = createHashHistory()

// Root route
const rootRoute = createRootRoute({
  component: App,
})

// Define routes
const overviewRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: Overview,
})

const floorPlanRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/floor-plan',
  component: FloorPlan,
})

const camerasRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/cameras',
  component: Cameras,
})

const shoppingListRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/shopping-list',
  component: ShoppingList,
})

const batteriesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/batteries',
  component: Batteries,
})

const alertsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/alerts',
  component: Alerts,
})

// Create route tree
const routeTree = rootRoute.addChildren([
  overviewRoute,
  floorPlanRoute,
  camerasRoute,
  shoppingListRoute,
  batteriesRoute,
  alertsRoute,
])

// Create router with hash-based routing for PWA compatibility
export const router = createRouter({
  routeTree,
  history: hashHistory,
})

// Register router for type safety
declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
