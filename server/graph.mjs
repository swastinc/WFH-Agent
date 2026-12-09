import { convert } from 'html-to-text';
export function statusText(content) {
  return convert(content, {wordwrap:false, selectors:[{selector:'a', options:{ignoreHref:true}}, {selector:'img', format:'skip'}]}).trim();
}
export class ServiceError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
export async function requestJson(url, options = {}, fetcher = fetch) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const response = await fetcher(url, {
      ...options,
      redirect: "error",
      signal: AbortSignal.timeout(30000),
    });
    if ((response.status === 429 || response.status >= 500) && attempt < 3) {
      const header = response.headers.get("retry-after");
      const seconds = header
        ? Number.isFinite(Number(header))
          ? Number(header)
          : (Date.parse(header) - Date.now()) / 1000
        : 2 ** attempt;
      if (seconds > 30)
        throw new ServiceError(
          429,
          "THROTTLED",
          "Service is throttled. Retry later.",
        );
      await new Promise((resolve) =>
        setTimeout(
          resolve,
          Math.max(1, seconds || 1) * 1000 + Math.random() * 300,
        ),
      );
      continue;
    }
    if (!response.ok)
      throw new ServiceError(
        response.status,
        "UPSTREAM_ERROR",
        `Service returned HTTP ${response.status}.`,
      );
    return response.json();
  }
}
export function graphClient(
  token,
  base = "https://graph.microsoft.com/v1.0",
  fetcher = fetch,
) {
  if (base !== "https://graph.microsoft.com/v1.0")
    throw new ServiceError(
      503,
      "CONFIGURATION",
      "Only the Microsoft Graph global v1.0 endpoint is supported.",
    );
  return async (path) => {
    const url = path.startsWith("https:")
      ? new URL(path)
      : new URL(base + path);
    if (
      url.origin !== "https://graph.microsoft.com" ||
      !url.pathname.startsWith("/v1.0/")
    )
      throw new ServiceError(
        502,
        "INVALID_GRAPH_LINK",
        "Invalid Graph pagination link.",
      );
    try {
      return await requestJson(
        url,
        { headers: { Authorization: `Bearer ${token}` } },
        fetcher,
      );
    } catch (e) {
      if (e.status === 403)
        throw new ServiceError(
          403,
          "GRAPH_PERMISSION",
          "Microsoft Graph denied access. Check delegated User.Read.All and Presence.Read.All admin consent and tenant policy.",
        );
      throw e;
    }
  };
}
export const profileFields =
  "id,displayName,userPrincipalName,jobTitle,department,officeLocation,accountEnabled";
export async function hierarchy(graph, managerId, recursive = true) {
  const visited = new Set([managerId]);
  const queue = [{ id: managerId, level: 0 }];
  const employees = [];
  while (queue.length) {
    const parent = queue.shift();
    let next = `/users/${encodeURIComponent(parent.id)}/directReports?$select=${profileFields}`;
    const pages = new Set();
    while (next) {
      if (pages.has(next))
        throw new ServiceError(
          502,
          "GRAPH_PAGINATION",
          "Circular Graph pagination detected.",
        );
      pages.add(next);
      const page = await graph(next);
      if (!Array.isArray(page.value))
        throw new ServiceError(
          502,
          "GRAPH_SCHEMA",
          "Invalid reporting hierarchy response.",
        );
      for (const user of page.value) {
        if (user["@odata.type"] !== "#microsoft.graph.user") continue;
        if (typeof user.id !== "string")
          throw new ServiceError(502, "GRAPH_SCHEMA", "Missing report ID.");
        if (visited.has(user.id)) continue;
        visited.add(user.id);
        if (visited.size > 5000)
          throw new ServiceError(
            422,
            "HIERARCHY_LIMIT",
            "Reporting hierarchy exceeds the configured safe limit; no partial result was returned.",
          );
        if (user.accountEnabled === null || user.accountEnabled === undefined)
          throw new ServiceError(
            403,
            "PROFILE_PERMISSION",
            "Graph did not return accountEnabled. Confirm full profile read permissions.",
          );
        if (user.accountEnabled === false) continue;
        employees.push({
          ...user,
          reportingManagerId: parent.id,
          level: parent.level + 1,
        });
        if (recursive) queue.push({ id: user.id, level: parent.level + 1 });
      }
      next = page["@odata.nextLink"] ?? null;
    }
  }
  return employees;
}
export async function mapLimited(items, limit, fn) {
  const result = new Array(items.length);
  let cursor = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (cursor < items.length) {
        const i = cursor++;
        result[i] = await fn(items[i]);
      }
    }),
  );
  return result;
}
export function readStatus(presence) {
  if (!Object.hasOwn(presence, "statusMessage"))
    return {
      state: "unavailable",
      message: null,
      published: null,
      expiry: null,
    };
  const status = presence.statusMessage;
  if (status === null || status.message === null)
    return { state: "missing", message: null, published: null, expiry: null };
  if (
    !status.message ||
    typeof status.message.content !== "string" ||
    !['text','html'].includes(status.message.contentType?.toLowerCase())
  )
    return {
      state: "unavailable",
      message: null,
      published: null,
      expiry: null,
    };
  const message = statusText(status.message.content);
  return {
    state: message ? "available" : "missing",
    message,
    published: status.publishedDateTime ?? null,
    expiry: status.expiryDateTime ?? null,
  };
}
