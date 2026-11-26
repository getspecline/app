import { Api } from "@specline/contract";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as HttpApiClient from "effect/http-api/HttpApiClient";
import * as FetchHttpClient from "effect/http/FetchHttpClient";

const client = HttpApiClient.make(Api, { baseUrl: window.location.origin });
type Client = Effect.Success<typeof client>;

/** A failed API call, with the server's error tag (NotFound, NotAllowed, Unauthorized, ...) and message. */
export class ApiError extends Error {
  constructor(
    readonly tag: string,
    message: string,
  ) {
    super(message);
  }
}

/** Calls the typed API. Responses are already decoded with the shared contract schemas. */
export async function call<A, E>(use: (api: Client) => Effect.Effect<A, E, never>): Promise<A> {
  const exit = await Effect.runPromiseExit(Effect.flatMap(client, use).pipe(Effect.provide(FetchHttpClient.layer)));
  if (Exit.isSuccess(exit)) return exit.value;
  const failure = exit.cause.reasons.find(Cause.isFailReason);
  const error = failure?.error as { _tag?: string; message?: string } | undefined;
  throw new ApiError(error?._tag ?? "Unknown", error?.message || Cause.pretty(exit.cause));
}
