import * as HttpApi from "effect/http-api/HttpApi";
import { describe, expect, it } from "vitest";
import { Api } from "./api.ts";

describe("Api errors", () => {
  // Errors must be listed as an array: a Schema.Union is one schema without a status, so every error went out as 500.
  it("answers every declared error with its own status, never 500", () => {
    const statuses: Record<string, number[]> = {};
    HttpApi.reflect(Api, {
      onGroup: () => {},
      onEndpoint: ({ endpoint, errors }) => {
        statuses[endpoint.identifier] = [...errors.keys()].sort();
      },
    });
    expect(Object.entries(statuses).filter(([, codes]) => codes.includes(500))).toEqual([]);
    expect(statuses.disconnectAgent).toEqual([401, 404]);
    expect(statuses.decide).toEqual([400, 401, 403, 404, 409]);
    expect(statuses.requestReview).toEqual([401, 403, 404, 409]);
    expect(statuses.move).toEqual([400, 401, 403, 404, 409]);
    expect(statuses.markNotificationRead).toEqual([401, 404]);
    expect(statuses.listPeople).toEqual([401]);
  });
});
