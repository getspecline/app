import * as HttpApi from "effect/http-api/HttpApi";
import * as HttpApiEndpoint from "effect/http-api/HttpApiEndpoint";
import * as HttpApiGroup from "effect/http-api/HttpApiGroup";
import * as Schema from "effect/Schema";

export const Health = HttpApiEndpoint.get("health", "/api/health", {
  success: Schema.Struct({ database: Schema.String, now: Schema.String }),
});

export const Echo = HttpApiEndpoint.post("echo", "/api/echo", {
  payload: Schema.Struct({ text: Schema.String.check(Schema.isMinLength(1)) }),
  success: Schema.Struct({ text: Schema.String }),
});

export class SystemGroup extends HttpApiGroup.make("system").add(Health).add(Echo) {}

export class Api extends HttpApi.make("specline").add(SystemGroup) {}
