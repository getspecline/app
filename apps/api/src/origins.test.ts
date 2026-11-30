import { describe, expect, it } from "vitest";
import { demoOriginAllowed, trustUnverifiedEmails } from "./origins.ts";

describe("trustUnverifiedEmails", () => {
  it("is honoured only when the site runs on a loopback address", () => {
    for (const base of ["http://localhost:1337", "http://localhost", "http://127.0.0.1:8787", "http://[::1]:1337"]) {
      expect(trustUnverifiedEmails(true, base)).toBe(true);
      expect(trustUnverifiedEmails(false, base)).toBe(false);
    }
    for (const base of ["https://specline.example", "http://localhost.evil.example", "http://10.0.0.5:1337", "not a url"]) {
      expect(trustUnverifiedEmails(true, base)).toBe(false);
    }
  });

  it("counts a *.localhost name as local over http or https, since it always resolves to loopback (RFC 6761)", () => {
    for (const base of ["https://specline.localhost", "http://specline.localhost:1355", "https://api.specline.localhost", "https://localhost"]) {
      expect(trustUnverifiedEmails(true, base)).toBe(true);
    }
  });

  it("does not count a .local (mDNS) name or a lookalike as local", () => {
    for (const base of ["http://specline.local", "https://specline.local:1337", "https://specline.localhost.example", "https://speclinelocalhost", "ftp://specline.localhost"]) {
      expect(trustUnverifiedEmails(true, base)).toBe(false);
    }
  });
});

describe("demoOriginAllowed", () => {
  it("allows a request without an Origin, and one from the site itself", () => {
    expect(demoOriginAllowed(null, "https://demo.specline.example")).toBe(true);
    expect(demoOriginAllowed("https://demo.specline.example", "https://demo.specline.example/")).toBe(true);
  });

  it("refuses another site", () => {
    expect(demoOriginAllowed("https://evil.example", "https://demo.specline.example")).toBe(false);
    expect(demoOriginAllowed("http://localhost:5173", "https://demo.specline.example")).toBe(false);
    expect(demoOriginAllowed("null", "https://demo.specline.example")).toBe(false);
  });

  it("allows the local dev server on another port when the site is local", () => {
    expect(demoOriginAllowed("http://localhost:5173", "http://localhost:1337")).toBe(true);
    expect(demoOriginAllowed("http://127.0.0.1:5173", "http://localhost:1337")).toBe(true);
    expect(demoOriginAllowed("https://evil.example", "http://localhost:1337")).toBe(false);
  });

  it("allows the local dev server when the site runs on a named .localhost address", () => {
    expect(demoOriginAllowed("https://specline.localhost", "https://specline.localhost")).toBe(true);
    expect(demoOriginAllowed("http://localhost:5173", "https://specline.localhost")).toBe(true);
    expect(demoOriginAllowed("http://specline.local", "https://specline.localhost")).toBe(false);
    expect(demoOriginAllowed("https://evil.example", "https://specline.localhost")).toBe(false);
  });
});
