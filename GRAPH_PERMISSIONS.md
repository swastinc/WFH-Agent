# Microsoft authentication and real WFH declarations

## Local setup

1. Create a **single-tenant Web application** in Microsoft Entra ID. Do not register this backend callback as an SPA callback.
2. Register `http://localhost:5173/auth/callback` as the Web redirect URI. Use `http://localhost:5173` consistently, not `127.0.0.1`, when signing in.
3. Add the delegated Graph permissions below and ask a tenant administrator to review/grant consent.
4. Copy `.env.example` to `.env`. Set `TENANT_ID`, `CLIENT_ID`, `CLIENT_SECRET` and a random `SESSION_SECRET` of at least 32 characters. Keep secrets out of Git and chat.
5. Set `AI_PROVIDER=openai`, your approved structured-output Chat Completions model in `AI_MODEL`, and `AI_API_KEY`. `AI_ENDPOINT` defaults to `https://api.openai.com/v1/chat/completions`.
6. Run `npm run server` in one terminal and `npm run dev` in another. Open `http://localhost:5173/my-team-wfh`, then Continue with Microsoft. Sign in as a manager with correctly maintained Entra direct-report relationships.
7. Refresh after consent/configuration changes. Environment changes require restarting the backend. No credentials are sent to React.

## Permissions (verified against Microsoft documentation, December 7, 2026)

| Permission        | Used type | Purpose                                                                           | Admin consent                                                                           |
| ----------------- | --------- | --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| User.Read         | Delegated | Signed-in `/me` profile                                                           | Normally no; tenant consent policies may require it                                     |
| User.Read.All     | Delegated | Full report profiles, manager/direct-report relationships and recursive hierarchy | Yes                                                                                     |
| Presence.Read.All | Delegated | Other reporting employees' Teams presence and supported statusMessage property    | Normally no per permission reference; tenant policies may require administrator consent |

MSAL also manages identity scopes and offline token refresh for the authorization-code flow. Do not enable implicit grant or request write permissions.

The directReports API permits basic delegated profile scopes for limited scenarios; this implementation needs full properties including accountEnabled, department and job title, so it requests User.Read.All. It fails closed if enabled-account information is not supplied. Do not add account-write permissions merely to suppress a read error; validate tenant policy and the specific response first.

Application `User.Read.All` and `Presence.Read.All` require admin consent and support relevant user endpoints, but are **not used** here: `/me` needs delegated authentication. Client secret authentication alone cannot identify a logged-in manager. No application-wide `/users` listing is performed. No status-message write permission is requested.

## Supported data and limitations

Employee details show current profile, Teams availability/activity, the returned status message, and AI classification. They do not display usage-report counts, attendance, or inferred first/last work times. Observed presence history and durations are calculated from session observations. `Reports.Read.All` and a Reports Reader role are not needed. Keep the authentication scopes `openid`, `profile`, and `offline_access` alongside the three delegated Graph permissions above. The app does not request report permissions.

- `GET /me?$select=...` identifies the manager. Its ID must match the authenticated Entra token's object ID and tenant.
- `GET /users/{id}/directReports?$select=...` walks only that manager's subtree with pagination, cycle protection, and direct/all scope selection. Disabled accounts are excluded. Missing account state aborts rather than assuming eligibility. Traversal over 5,000 visited accounts fails explicitly, without partial results.
- `GET /users/{id}/presence` supplies availability/activity and, when returned, `statusMessage.message.content`. An omitted statusMessage property means **unavailable**, not “No Status Message.” Explicit null/empty message means no configured message. No activity timestamp is invented.
- **Graph does not expose `publishedDateTime` or `expiryDateTime` when requesting another user's presence.** Relative “today,” “tomorrow,” and “until Friday” cannot be anchored reliably without publication time. The AI is instructed not to invent dates; server validation prevents a positive today assertion without trusted timing or explicit ISO date bounds. A clear declaration can be WFH Confirmed while “WFH today” remains Unknown. This is declaration interpretation, not attendance, physical-location verification, or productivity measurement.
- Known expired messages are not current evidence. Unknown expiry is not presented as “never expires.” Only UTC expiry metadata is interpreted automatically; unsupported timezone metadata produces Unclear.
- Teams presence is available for work/school accounts in supported Teams tenants; personal accounts are unsupported. The presence API documentation does not list an additional metered API entitlement, but tenant Teams provisioning, policy and licensing must be validated using real accounts. Global Graph v1.0 is supported here; national-cloud deployment needs separate authority/endpoint configuration and validation. China presence is unsupported in the referenced API table.
- Presence GET is documented at 1,500 requests per 30 seconds per app/tenant. This implementation uses three workers per sync and two simultaneous syncs globally, honors Retry-After and retries transient responses. JSON batching is deliberately not used for presence: individual requests retain per-request retries/error handling. Hierarchy pagination is sequential.

## Security and retention

Profile thumbnails are fetched through the signed-in backend only for IDs in the manager's most recent reporting snapshot (authorization expires after two minutes without a successful refresh). Existing delegated User.Read.All covers photo reads. Missing/denied photos use initials. Status messages are converted from HTML to plain text before classification and display.

The authenticated workspace samples presence after each refresh and polls again after one minute while open. Notifications use session memory: an Away transition requires a known non-Away observation followed by Away/BeRightBack within five minutes. Away/BeRightBack are one category. Long Away/Offline alerts require consecutive observations of the same category with no gap over five minutes, clipped to the current team calendar day. No durations are extrapolated beyond the last check. Initial Away and unobserved periods do not add transition counts. Settings default to 20 minutes and 3 Away transitions, saved per account in this browser. Alerts are current in-app conditions, not email or push messages. Signing out or restarting the server clears observations. Counts cover only recorded activity, not a complete day's history.

Microsoft authorization code + PKCE, state, nonce and tenant/identity validation run on the backend through MSAL Python. Tokens and classifications are scoped to individual server-side sessions. Cookies are HttpOnly/SameSite=Lax. No client-supplied manager ID is accepted. All Graph calls occur server-side. The frontend only receives results for the authenticated manager's current subtree. Refresh rebuilds the hierarchy before retrieving presence.

Classification sends only the status text, current date/timezone and available message timestamps to OpenAI, never employee names/IDs or profiles. Text can itself contain personal data: use an organization-approved OpenAI project and data-processing policy. Requests set `store:false`; this is not a claim of zero provider-side retention. Prompt instructions treat status text as untrusted and exclude personal reasons from the explanation. Responses use strict JSON schema plus runtime validation. Confidence is a model estimate, not a calibrated probability.

Unchanged-message classification caching is session-isolated, hashed, includes date/model/context, and defaults to 15 minutes (maximum one hour). No disk/database persistence. Snapshot reuse is at most 60 seconds, with a 15-second forced-refresh cooldown. Automatic refresh defaults to 300 seconds. Sessions expire after eight hours; logout clears session caches. Errors log status/code only, never tokens or message contents. Browser responses use no-store. Closing the detail dialog or refreshing clears selected details.

The container can run on a single HTTPS-hosted instance for a pilot. Set `APP_ORIGIN` to the public HTTPS origin, `REDIRECT_URI` to the matching `/auth/callback` URL, and register that URL as a Web redirect URI. The Python BFF binds to the host-provided `PORT`. Session and observed-presence stores are in process memory: restarts sign users out and erase observations, and multiple instances are unsupported. Configure durable shared session and token storage before scaling. Client-secret authentication is implemented; certificate credentials are not yet wired. No real tenant/AI validation can be claimed without credentials and consent.

## Sources

- [Get user](https://learn.microsoft.com/en-us/graph/api/user-get?view=graph-rest-1.0)
- [Direct reports](https://learn.microsoft.com/en-us/graph/api/user-list-directreports?view=graph-rest-1.0)
- [Manager relationship](https://learn.microsoft.com/en-us/graph/api/user-list-manager?view=graph-rest-1.0)
- [Get presence](https://learn.microsoft.com/en-us/graph/api/presence-get?view=graph-rest-1.0)
- [Status message schema and metadata restrictions](https://learn.microsoft.com/en-us/graph/api/resources/presencestatusmessage?view=graph-rest-1.0)
- [Permission consent reference](https://learn.microsoft.com/en-us/graph/permissions-reference)
- [MSAL token acquisition and refresh](https://learn.microsoft.com/en-us/entra/msal/javascript/node/acquire-token-requests)
- [OpenAI structured outputs](https://developers.openai.com/api/docs/guides/structured-outputs?api-mode=chat)

## Validation still required with your tenant

Sign in as two different managers and verify isolation, direct/all scopes, disabled accounts, missing relationships, actual message field availability, consent denial/revocation, session expiry, OpenAI refusal/throttling, and real date-specific declarations. Unit fixtures live only in test files and are never exposed by this feature. All employee pages are behind Microsoft authentication. The previous mock employee source and demo routes have been removed.
