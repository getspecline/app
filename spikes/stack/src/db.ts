import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Redacted from "effect/Redacted";

/** Postgres, reached through Hyperdrive. Locally Hyperdrive passes straight through to Docker Postgres. */
export const Database = Cloudflare.Hyperdrive.Connection("Database", {
  // Placeholder until specline is deployed: the Neon branch's origin goes here.
  origin: {
    scheme: "postgres",
    host: "db.invalid",
    database: "specline",
    user: "specline",
    password: Redacted.make("not-deployed"),
  },
  dev: {
    scheme: "postgres",
    host: "localhost",
    port: 5434,
    database: "specline",
    user: "specline",
    password: Redacted.make("specline"),
    sslmode: "disable",
  },
});
