import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRootRoute, createRoute, createRouter, Outlet, redirect, RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Components } from "./pages/Components";
import { Consent } from "./pages/Consent";
import { Dashboard } from "./pages/Dashboard";
import { Layout, OpenWorkspace } from "./pages/Layout";
import { Login } from "./pages/Login";
import { NewWorkspace, newWorkspaceSearch } from "./pages/NewWorkspace";
import { Spec } from "./pages/Spec";
import { Settings } from "./pages/Settings";
import { SettingsAgents } from "./pages/SettingsAgents";
import { SettingsTeam } from "./pages/SettingsTeam";
import { SettingsWorkspace } from "./pages/SettingsWorkspace";
import { Specs } from "./pages/Specs";
import { useLiftSplash } from "./splash";
import "@specline/ui/styles.css";

function Root() {
  useLiftSplash();
  return <Outlet />;
}

const root = createRootRoute({ component: Root });
const login = createRoute({ getParentRoute: () => root, path: "/login", component: Login });
const consent = createRoute({ getParentRoute: () => root, path: "/consent", component: Consent });
const newWorkspace = createRoute({ getParentRoute: () => root, path: "/new", validateSearch: newWorkspaceSearch, component: NewWorkspace });
// Opens the last workspace this browser was in, or the account's first one.
const home = createRoute({ getParentRoute: () => root, path: "/", component: OpenWorkspace });
// Addresses from before workspaces: the same page in the last or first workspace.
const oldAddresses = ["/specs", "/specs/$", "/settings", "/settings/$", "/agents"].map((path) => createRoute({ getParentRoute: () => root, path, component: OpenWorkspace }));
const app = createRoute({ getParentRoute: () => root, path: "/$workspace", component: Layout });
const dashboard = createRoute({ getParentRoute: () => app, path: "/", component: Dashboard });
const specs = createRoute({ getParentRoute: () => app, path: "/specs", component: Specs });
const spec = createRoute({ getParentRoute: () => app, path: "/specs/$slug", component: Spec });
const settings = createRoute({ getParentRoute: () => app, path: "/settings", component: Settings });
const settingsIndex = createRoute({ getParentRoute: () => settings, path: "/", beforeLoad: ({ params }) => { throw redirect({ to: "/$workspace/settings/team", params, replace: true }); } });
const settingsWorkspace = createRoute({ getParentRoute: () => settings, path: "/workspace", component: SettingsWorkspace });
const settingsTeam = createRoute({ getParentRoute: () => settings, path: "/team", component: SettingsTeam });
const settingsAgents = createRoute({ getParentRoute: () => settings, path: "/agents", component: SettingsAgents });
// The old Agents page lives in Settings now.
const agents = createRoute({ getParentRoute: () => app, path: "/agents", beforeLoad: ({ params }) => { throw redirect({ to: "/$workspace/settings/agents", params, replace: true }); } });
// Not linked anywhere: the elements a spec can contain, for agents and people writing specs.
const components = createRoute({ getParentRoute: () => app, path: "/_components", component: Components });
const router = createRouter({
  routeTree: root.addChildren([
    login,
    consent,
    newWorkspace,
    home,
    ...oldAddresses,
    app.addChildren([dashboard, specs, spec, agents, settings.addChildren([settingsIndex, settingsWorkspace, settingsTeam, settingsAgents]), components]),
  ]),
});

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
