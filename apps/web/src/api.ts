import { Api, WORKSPACE_HEADER } from "@specline/contract";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as HttpApiClient from "effect/http-api/HttpApiClient";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import { currentWorkspace } from "./workspace";

/** The API client; every request names `workspace` in the workspace header when there is one. */
const clientFor = (workspace: string | null) =>
  HttpApiClient.make(Api, {
    baseUrl: window.location.origin,
    transformClient: workspace ? HttpClient.mapRequest(HttpClientRequest.setHeader(WORKSPACE_HEADER, workspace)) : undefined,
  });
type Client = Effect.Success<ReturnType<typeof clientFor>>;

/** A failed API call, with the server's error tag (NotFound, NotAllowed, Unauthorized, ...) and message. */
export class ApiError extends Error {
  constructor(
    readonly tag: string,
    message: string,
  ) {
    super(message);
  }
}

/**
 * Calls the typed API. Responses are already decoded with the shared contract schemas. The call is
 * made in `workspace` when given, else in the workspace of the address bar, else in none.
 */
export async function call<A, E>(use: (api: Client) => Effect.Effect<A, E, never>, options?: { workspace?: string }): Promise<A> {
  const client = clientFor(options?.workspace ?? currentWorkspace());
  const exit = await Effect.runPromiseExit(Effect.flatMap(client, use).pipe(Effect.provide(FetchHttpClient.layer)));
  if (Exit.isSuccess(exit)) return exit.value;
  const failure = exit.cause.reasons.find(Cause.isFailReason);
  const error = failure?.error as { _tag?: string; message?: string } | undefined;
  throw new ApiError(error?._tag ?? "Unknown", error?.message || Cause.pretty(exit.cause));
}
