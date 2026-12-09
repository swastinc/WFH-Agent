import "dotenv/config";
import { presenceSpans } from './presence-spans.mjs';
import express from "express";
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import session from "express-session";
import { randomBytes, createHash } from "node:crypto";
import { ConfidentialClientApplication } from "@azure/msal-node";
import {
  graphClient,
  hierarchy,
  mapLimited,
  profileFields,
  readStatus,
  ServiceError,
} from "./graph.mjs";
import { createClassifier } from "./classifier.mjs";
import { publicError, errorDiagnostics } from "./errors.mjs";

const env = process.env;
const origin = env.APP_ORIGIN || "http://localhost:5173";
const redirectUri = env.REDIRECT_URI || origin + "/auth/callback";
if (env.NODE_ENV === 'production' && (!origin.startsWith('https://') || redirectUri !== origin + '/auth/callback'))
  throw new Error('Production requires HTTPS APP_ORIGIN and matching REDIRECT_URI.');
const required = ["TENANT_ID", "CLIENT_ID", "CLIENT_SECRET", "SESSION_SECRET"];
const missing = () =>
  required.filter(
    (k) => !env[k] || (k === "SESSION_SECRET" && env[k].length < 32),
  );
const scopes = ["User.Read", "User.Read.All", "Presence.Read.All"];
const contexts = new Map();
const app = express();
if (env.NODE_ENV === 'production') app.set('trust proxy', 1);
app.disable("x-powered-by");
app.use(express.json({ limit: "4kb" }));
app.use((req, res, next) => {
  res.set({
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
  });
  next();
});
app.use(
  session({
    name: "worksphere.sid",
    secret: env.SESSION_SECRET || randomBytes(48).toString("hex"),
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      secure: origin.startsWith("https:"),
      maxAge: 8 * 3600 * 1000,
    },
  }),
);
function context(req) {
  const ctx = contexts.get(req.sessionID);
  if (!ctx?.account || ctx.expires <= Date.now())
    throw new ServiceError(
      401,
      "SIGN_IN_REQUIRED",
      "Sign in with your Microsoft work account.",
    );
  return ctx;
}
setInterval(() => {
  for (const ctx of contexts.values()) {
    ctx.classifier?.prune();
    if (ctx.snapshot && Date.now() - ctx.snapshot.created >= 60000)
      ctx.snapshot = null;
  }
  for (const [key, ctx] of contexts)
    if (ctx.expires <= Date.now()) {
      ctx.classifier?.clear();
      contexts.delete(key);
    }
}, 60000).unref();
app.get("/api/session", (req, res) => {
  const ctx = contexts.get(req.sessionID);
  res.json({
    configured: missing().length === 0,
    missing: missing(),
    authenticated: !!ctx?.account && ctx.expires > Date.now(),
    manager: ctx?.account
      ? {
          name: ctx.account.name ?? null,
          email: ctx.account.username ?? null,
        }
      : null,
    aiConfigured: !!env.AI_API_KEY && !!env.AI_MODEL,
    autoRefreshSeconds: Math.max(60, Number(env.AUTO_REFRESH_SECONDS) || 300),
  });
});
app.get("/auth/login", async (req, res, next) => {
  try {
    if (missing().length)
      throw new ServiceError(
        503,
        "CONFIGURATION",
        "Complete the backend .env configuration first.",
      );
    if (
      !/^[\da-f-]{36}$/i.test(env.TENANT_ID) ||
      !/^[\da-f-]{36}$/i.test(env.CLIENT_ID)
    )
      throw new ServiceError(
        503,
        "CONFIGURATION",
        "Tenant and client IDs must be GUIDs.",
      );
    const cca = new ConfidentialClientApplication({
      auth: {
        clientId: env.CLIENT_ID,
        authority: `https://login.microsoftonline.com/${env.TENANT_ID}`,
        clientSecret: env.CLIENT_SECRET,
      },
      system: {
        loggerOptions: { piiLoggingEnabled: false, loggerCallback: () => {} },
      },
    });
    const verifier = randomBytes(32).toString("base64url");
    const state = randomBytes(32).toString("hex");
    const nonce = randomBytes(32).toString("hex");
    contexts.set(req.sessionID, {
      cca,
      verifier,
      state,
      nonce,
      expires: Date.now() + 10 * 60000,
    });
    req.session.loginStarted = true;
    const url = await cca.getAuthCodeUrl({
      scopes,
      redirectUri,
      state,
      nonce,
      codeChallenge: createHash("sha256").update(verifier).digest("base64url"),
      codeChallengeMethod: "S256",
      prompt: "select_account",
    });
    req.session.save((err) => (err ? next(err) : res.redirect(url)));
  } catch (e) {
    next(e);
  }
});
app.get('/api/employees/:id/photo', async (req, res, next) => {
  try {
    const ctx = context(req);
    if (!ctx.photoAccess?.ids.has(req.params.id) || Date.now()-ctx.photoAccess.updated > 120000)
      return res.sendStatus(404);
    const token = await ctx.cca.acquireTokenSilent({account:ctx.account, scopes});
    const response = await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(req.params.id)}/photos/48x48/$value`, {
      headers:{Authorization:`Bearer ${token.accessToken}`}, redirect:'error', signal:AbortSignal.timeout(15000),
    });
    if (!response.ok) return res.sendStatus(response.status === 404 ? 404 : 502);
    const type = response.headers.get('content-type')?.split(';')[0];
    if (!['image/jpeg','image/png','image/webp'].includes(type)) return res.sendStatus(502);
    const bytes = Buffer.from(await response.arrayBuffer());
    if(bytes.length > 1024*1024) return res.sendStatus(502);
    res.type(type).send(bytes);
  } catch(e) { next(e); }
});
app.get("/auth/callback", async (req, res, next) => {
  const oldId = req.sessionID;
  const ctx = contexts.get(oldId);
  try {
    if (
      !ctx ||
      ctx.expires <= Date.now() ||
      typeof req.query.state !== "string" ||
      req.query.state !== ctx.state ||
      typeof req.query.code !== "string"
    )
      throw new ServiceError(
        401,
        "AUTH_FAILED",
        "Microsoft sign-in was cancelled, denied, or expired. Try signing in again.",
      );
    ctx.state = null;
    const token = await ctx.cca.acquireTokenByCode({
      code: req.query.code,
      scopes,
      redirectUri,
      codeVerifier: ctx.verifier,
      nonce: ctx.nonce,
      nonce: ctx.nonce,
    });
    if (
      token.idTokenClaims?.tid?.toLowerCase() !== env.TENANT_ID.toLowerCase() ||
      token.idTokenClaims?.nonce !== ctx.nonce ||
      !token.account
    )
      throw new ServiceError(
        401,
        "AUTH_FAILED",
        "Microsoft identity validation failed.",
      );
    ctx.account = token.account;
    ctx.oid = token.idTokenClaims.oid;
    ctx.expires = Date.now() + 8 * 3600 * 1000;
    ctx.classifier = createClassifier({
      apiKey: env.AI_API_KEY,
      model: env.AI_MODEL,
      provider: env.AI_PROVIDER || "openai",
      endpoint: env.AI_ENDPOINT || "https://api.openai.com/v1/chat/completions",
      timezone: env.TEAM_TIMEZONE || "Asia/Kolkata",
      minConfidence: Number(env.MIN_CONFIDENCE) || 0.85,
      retention: Math.max(
        0,
        Math.min(3600, Number(env.CLASSIFICATION_RETENTION_SECONDS) || 900),
      ),
    });
    delete ctx.verifier;
    delete ctx.nonce;
    await new Promise((resolve, reject) =>
      req.session.regenerate((e) => (e ? reject(e) : resolve())),
    );
    contexts.delete(oldId);
    contexts.set(req.sessionID, ctx);
    req.session.signedIn = true;
    req.session.save((err) =>
      err ? next(err) : res.redirect(origin + "/overview"),
    );
  } catch (e) {
    contexts.delete(oldId);
    next(e);
  }
});
app.post("/auth/logout", (req, res) => {
  if (req.get("origin") !== origin)
    return res.status(403).json({ error: "Invalid request origin." });
  const ctx = contexts.get(req.sessionID);
  ctx?.classifier?.clear();
  contexts.delete(req.sessionID);
  req.session.destroy(() => {
    res.clearCookie("worksphere.sid");
    res.json({ ok: true });
  });
});
let activeSyncs = 0;
app.get("/api/my-team", async (req, res, next) => {
  let ctx;
  let acquired = false;
  try {
    ctx = context(req);
    if (Object.keys(req.query).some((k) => !["scope", "refresh"].includes(k)))
      throw new ServiceError(
        400,
        "INVALID_QUERY",
        "Only reporting scope and refresh are accepted; manager IDs cannot be supplied.",
      );
    const scope = req.query.scope ?? "all";
    if (!["all", "direct"].includes(scope))
      throw new ServiceError(400, "INVALID_SCOPE", "Invalid reporting scope.");
    const today = new Intl.DateTimeFormat("en-CA", {
      timeZone: env.TEAM_TIMEZONE || "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
    if (
      ctx.snapshot?.scope === scope &&
      ctx.snapshot.today === today &&
      Date.now() - ctx.snapshot.created <
        (req.query.refresh === "true" ? 15000 : 60000)
    )
      return res.json(ctx.snapshot.data);
    if (ctx.busy || activeSyncs >= 2)
      throw new ServiceError(
        429,
        "SYNC_BUSY",
        "A synchronization is already running. Retry shortly.",
      );
    ctx.busy = true;
    activeSyncs++;
    acquired = true;
    let token;
    try {
      token = await ctx.cca.acquireTokenSilent({
        account: ctx.account,
        scopes,
      });
    } catch {
      throw new ServiceError(
        401,
        "SIGN_IN_REQUIRED",
        "Your Microsoft session needs sign-in again.",
      );
    }
    const graph = graphClient(
      token.accessToken,
      env.GRAPH_BASE_URL || "https://graph.microsoft.com/v1.0",
    );
    const manager = await graph(`/me?$select=${profileFields}`);
    if (manager.id !== ctx.oid)
      throw new ServiceError(
        403,
        "IDENTITY_MISMATCH",
        "Authenticated manager identity does not match Graph.",
      );
    const team = await hierarchy(graph, manager.id, scope === "all");
    const rows = await mapLimited(team, 3, async (user) => {
      const presence = await graph(
        `/users/${encodeURIComponent(user.id)}/presence`,
      );
      if (presence.id !== user.id)
        throw new ServiceError(
          502,
          "GRAPH_SCHEMA",
          "Presence identity mismatch.",
        );
      const status = readStatus(presence);
      return {
        presenceObservedAt: new Date().toISOString(),
        id: user.id,
        name: user.displayName ?? null,
        principalName: user.userPrincipalName ?? null,
        designation: user.jobTitle ?? null,
        department: user.department ?? null,
        officeLocation: user.officeLocation ?? null,
        reportingManagerId: user.reportingManagerId,
        level: user.level,
        presence: presence.availability ?? null,
        activity: presence.activity ?? null,
        statusMessage: status.message,
        statusState: status.state,
        published: status.published,
        expiry: status.expiry,
        classification: await ctx.classifier.classify(status, today),
      };
    });
    ctx.presenceHistory ??= new Map();
    const currentIds = new Set(rows.map(row => row.id));
    ctx.photoAccess = { ids: currentIds, updated: Date.now() };
    for (const id of ctx.presenceHistory.keys()) {
      if (!currentIds.has(id)) ctx.presenceHistory.delete(id);
    }
    for (const row of rows) {
      const history = (ctx.presenceHistory.get(row.id) ?? [])
        .filter(item => Date.parse(item.observedAt) > Date.now() - 8 * 3600 * 1000);
      history.push({ observedAt: row.presenceObservedAt, presence: row.presence, activity: row.activity });
      row.presenceHistory = history.slice(-6000);
      ctx.presenceHistory.set(row.id, row.presenceHistory);
      row.presenceSpans = presenceSpans(row.presenceHistory, env.TEAM_TIMEZONE || 'Asia/Kolkata');
    }
    const data = {
      manager: { id: manager.id, name: manager.displayName ?? null },
      scope,
      rows,
      lastSyncedAt: new Date().toISOString(),
      today,
    };
    ctx.snapshot = { scope, today, created: Date.now(), data };
    res.json(data);
  } catch (e) {
    if (ctx) ctx.snapshot = null;
    next(e);
  } finally {
    if (acquired) {
      ctx.busy = false;
      activeSyncs--;
    }
  }
});
app.use((error, req, res, _next) => {
  const diagnostics = errorDiagnostics(error);
  error = publicError(error);
  const status = error instanceof ServiceError ? error.status : 502;
  const code = error instanceof ServiceError ? error.code : "CONNECTION_ERROR";
  console.error(JSON.stringify({ event: "request_failed", code, status, ...diagnostics }));
  res.status(status >= 400 && status < 600 ? status : 502).json({
    code,
    error:
      error instanceof ServiceError
        ? error.message
        : "Connection failed. Check backend configuration and try again. No results were substituted.",
  });
});
if (env.NODE_ENV === 'production') {
  const dist = fileURLToPath(new URL('../dist/', import.meta.url));
  app.use(express.static(dist, {index:false}));
  app.get(/^(?!\/(?:api|auth)(?:\/|$)).*/, (_req,res) => res.sendFile(join(dist,'index.html')));
}
const port = Number(env.PORT) || 3001;
const host = env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1';
app.listen(port, host, () =>
  console.log(
    "WorkSphere API listening on port " + port,
  ),
);
