import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRootRoute, createRoute, createRouter, Outlet, redirect, RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Components } from "./pages/Components";
import { Consent } from "./pages/Consent";
import { Dashboard } from "./pages/Dashboard";
import { Layout } from "./pages/Layout";
import { Login } from "./pages/Login";
import { Spec } from "./pages/Spec";
import { Settings } from "./pages/Settings";
import { SettingsAgents } from "./pages/SettingsAgents";
import { SettingsTeam } from "./pages/SettingsTeam";
import { Specs } from "./pages/Specs";
import "@specline/ui/styles.css";

const root = createRootRoute({ component: Outlet });
const login = createRoute({ getParentRoute: () => root, path: "/login", component: Login });
const consent = createRoute({ getParentRoute: () => root, path: "/consent", component: Consent });
const app = createRoute({ getParentRoute: () => root, id: "app", component: Layout });
const dashboard = createRoute({ getParentRoute: () => app, path: "/", component: Dashboard });
const specs = createRoute({ getParentRoute: () => app, path: "/specs", component: Specs });
const spec = createRoute({ getParentRoute: () => app, path: "/specs/$slug", component: Spec });
const settings = createRoute({ getParentRoute: () => app, path: "/settings", component: Settings });
const settingsIndex = createRoute({ getParentRoute: () => settings, path: "/", beforeLoad: () => { throw redirect({ to: "/settings/team", replace: true }); } });
const settingsTeam = createRoute({ getParentRoute: () => settings, path: "/team", component: SettingsTeam });
const settingsAgents = createRoute({ getParentRoute: () => settings, path: "/agents", component: SettingsAgents });
// The old Agents page lives in Settings now.
const agents = createRoute({ getParentRoute: () => app, path: "/agents", beforeLoad: () => { throw redirect({ to: "/settings/agents", replace: true }); } });
// Not linked anywhere: the elements a spec can contain, for agents and people writing specs.
const components = createRoute({ getParentRoute: () => app, path: "/_components", component: Components });
const router = createRouter({ routeTree: root.addChildren([login, consent, app.addChildren([dashboard, specs, spec, agents, settings.addChildren([settingsIndex, settingsTeam, settingsAgents]), components])]) });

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
