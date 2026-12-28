import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRootRoute, createRoute, createRouter, Outlet, redirect, RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Consent } from "./pages/Consent";
import { Dashboard } from "./pages/Dashboard";
import { Help, helpSearch } from "./pages/Help";
import { Layout, OpenWorkspace } from "./pages/Layout";
import { Login } from "./pages/Login";
import { ForgotPassword, ResetPassword } from "./pages/PasswordReset";
import { NewWorkspace, newWorkspaceSearch } from "./pages/NewWorkspace";
import { Spec } from "./pages/Spec";
import { Agents } from "./pages/Agents";
import { Settings } from "./pages/Settings";
import { Knowledge, KnowledgeReader } from "./pages/Knowledge";
import { Specs } from "./pages/Specs";
import { useLiftSplash } from "./splash";
import "@specline/ui/styles.css";

function Root() {
  useLiftSplash();
  return <Outlet />;
}

const root = createRootRoute({ component: Root });
const login = createRoute({ getParentRoute: () => root, path: "/login", component: Login });
const forgotPassword = createRoute({ getParentRoute: () => root, path: "/forgot-password", component: ForgotPassword });
const resetPassword = createRoute({ getParentRoute: () => root, path: "/reset-password", component: ResetPassword });
const consent = createRoute({ getParentRoute: () => root, path: "/consent", component: Consent });
const newWorkspace = createRoute({ getParentRoute: () => root, path: "/new", validateSearch: newWorkspaceSearch, component: NewWorkspace });
// Opens the last workspace this browser was in, or the account's first one.
const home = createRoute({ getParentRoute: () => root, path: "/", component: OpenWorkspace });
// Addresses from before workspaces: the same page in the last or first workspace.
const oldAddresses = ["/specs", "/specs/$", "/settings", "/settings/$", "/agents"].map((path) => createRoute({ getParentRoute: () => root, path, component: OpenWorkspace }));
const app = createRoute({ getParentRoute: () => root, path: "/$workspace", component: Layout });
const dashboard = createRoute({ getParentRoute: () => app, path: "/", component: Dashboard });
const knowledge = createRoute({ getParentRoute: () => app, path: "/knowledge", component: Knowledge });
const entry = createRoute({ getParentRoute: () => app, path: "/knowledge/$slug", component: KnowledgeReader });
const specs = createRoute({ getParentRoute: () => app, path: "/specs", component: Specs });
const spec = createRoute({ getParentRoute: () => app, path: "/specs/$slug", component: Spec });
const settings = createRoute({ getParentRoute: () => app, path: "/settings", component: Settings });
// Settings used to have a tab at each of these; the workspace and the team share one page now, agents have their own.
const oldSettings = ["/settings/workspace", "/settings/team"].map((path) => createRoute({ getParentRoute: () => app, path, beforeLoad: ({ params }) => { throw redirect({ to: "/$workspace/settings", params, replace: true }); } }));
const oldSettingsAgents = createRoute({ getParentRoute: () => app, path: "/settings/agents", beforeLoad: ({ params }) => { throw redirect({ to: "/$workspace/agents", params, replace: true }); } });
const agents = createRoute({ getParentRoute: () => app, path: "/agents", component: Agents });
const help = createRoute({ getParentRoute: () => app, path: "/help", validateSearch: helpSearch, component: Help });
// The elements a spec can contain used to live here, unlinked; agents and people may still have the address.
const components = createRoute({ getParentRoute: () => app, path: "/_components", beforeLoad: ({ params }) => { throw redirect({ to: "/$workspace/help", params, search: { topic: "elements" }, replace: true }); } });
const router = createRouter({
  routeTree: root.addChildren([
    login,
    forgotPassword,
    resetPassword,
    consent,
    newWorkspace,
    home,
    ...oldAddresses,
    app.addChildren([dashboard, knowledge, entry, specs, spec, agents, settings, ...oldSettings, oldSettingsAgents, help, components]),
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
