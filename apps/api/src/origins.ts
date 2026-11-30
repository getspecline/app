const originOf = (url: string): URL | null => {
  try {
    return new URL(url);
  } catch {
    return null;
  }
};

/**
 * localhost, any *.localhost name (always loopback, RFC 6761), 127.0.0.1 or [::1], over http or https
 * on any port: a site only this machine can reach. A .local name is not: mDNS answers it from the network.
 */
export const isLoopback = (url: string) => {
  const parsed = originOf(url);
  if (parsed?.protocol !== "http:" && parsed?.protocol !== "https:") return false;
  const host = parsed.hostname;
  return host === "localhost" || host.endsWith(".localhost") || host === "127.0.0.1" || host === "[::1]";
};

/**
 * Whether to link invites to accounts whose email is not verified. Only ever on a local site: on a
 * deployed one anyone could sign up with someone else's email and take their invites.
 */
export const trustUnverifiedEmails = (flag: boolean, baseURL: string) => flag && isLoopback(baseURL);

/**
 * Whether a demo sign-in may come from this Origin: none (curl, scripts), the site's own, or for a local
 * site any loopback origin, since the web dev server proxies from another port.
 */
export const demoOriginAllowed = (origin: string | null, baseURL: string) => {
  if (origin === null) return true;
  if (origin === originOf(baseURL)?.origin) return true;
  return isLoopback(baseURL) && isLoopback(origin);
};
