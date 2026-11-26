import { oauthProviderClient } from "@better-auth/oauth-provider/client";
import { createAuthClient } from "better-auth/react";

/** Better Auth in the browser. The OAuth plugin carries an agent's authorization request through sign-in. */
export const authClient = createAuthClient({ plugins: [oauthProviderClient()] });
