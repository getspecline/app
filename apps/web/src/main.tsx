import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRootRoute, createRoute, createRouter, Outlet, RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Agents } from "./pages/Agents";
import { Components } from "./pages/Components";
import { Consent } from "./pages/Consent";
import { Dashboard } from "./pages/Dashboard";
import { Layout } from "./pages/Layout";
import { Login } from "./pages/Login";
import { Spec } from "./pages/Spec";
import { Specs } from "./pages/Specs";
import "./styles.css";
import "./app.css";

const root = createRootRoute({ component: Outlet });
const login = createRoute({ getParentRoute: () => root, path: "/login", component: Login });
const consent = createRoute({ getParentRoute: () => root, path: "/consent", component: Consent });
const app = createRoute({ getParentRoute: () => root, id: "app", component: Layout });
const dashboard = createRoute({ getParentRoute: () => app, path: "/", component: Dashboard });
const specs = createRoute({ getParentRoute: () => app, path: "/specs", component: Specs });
const spec = createRoute({ getParentRoute: () => app, path: "/specs/$slug", component: Spec });
const agents = createRoute({ getParentRoute: () => app, path: "/agents", component: Agents });

const components = createRoute({ getParentRoute: () => app, path: "/components", component: Components });
const router = createRouter({ routeTree: root.addChildren([login, consent, app.addChildren([dashboard, specs, spec, agents, components])]) });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

const queryClient = new QueryClient();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
