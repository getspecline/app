import * as HttpApi from "effect/http-api/HttpApi";
import * as HttpApiEndpoint from "effect/http-api/HttpApiEndpoint";
import * as HttpApiError from "effect/http-api/HttpApiError";
import * as HttpApiGroup from "effect/http-api/HttpApiGroup";
import * as Schema from "effect/Schema";
import { AlreadyDecided, InvalidInput, NotAllowed, NotFound, WrongStatus } from "./errors.ts";
import { Decision, DocumentSummary, DocumentView, Role, Status } from "./model.ts";

export const Me = Schema.Struct({ id: Schema.String, name: Schema.String, email: Schema.String, role: Role });
export type Me = typeof Me.Type;

const IdParams = Schema.Struct({ id: Schema.String });

export const GetMe = HttpApiEndpoint.get("me", "/api/me", { success: Me, error: HttpApiError.Unauthorized });

export const ListDocuments = HttpApiEndpoint.get("list", "/api/documents", {
  success: Schema.Array(DocumentSummary),
  error: HttpApiError.Unauthorized,
});

export const GetDocument = HttpApiEndpoint.get("get", "/api/documents/:id", {
  params: IdParams,
  query: Schema.Struct({ revision: Schema.optional(Schema.String) }),
  success: DocumentView,
  error: Schema.Union([HttpApiError.Unauthorized, NotFound]),
});

export const Decide = HttpApiEndpoint.post("decide", "/api/documents/:id/decision", {
  params: IdParams,
  payload: Schema.Struct({ decision: Decision, reason: Schema.optional(Schema.String) }),
  success: Schema.Struct({ status: Status }),
  error: Schema.Union([HttpApiError.Unauthorized, NotFound, NotAllowed, AlreadyDecided, WrongStatus, InvalidInput]),
});

export const ConnectedAgent = Schema.Struct({ name: Schema.String, connectedAt: Schema.String });
export type ConnectedAgent = typeof ConnectedAgent.Type;

/** What the onboarding needs: where agents connect, and which ones this person has connected. */
export const ListAgents = HttpApiEndpoint.get("agents", "/api/agents", {
  success: Schema.Struct({ mcpUrl: Schema.String, agents: Schema.Array(ConnectedAgent) }),
  error: HttpApiError.Unauthorized,
});

export class DocumentsGroup extends HttpApiGroup.make("documents").add(GetMe).add(ListDocuments).add(GetDocument).add(Decide).add(ListAgents) {}

/** The JSON API the web app calls. The Worker implements it; the web app derives a typed client from it. */
export class Api extends HttpApi.make("specline").add(DocumentsGroup) {}
