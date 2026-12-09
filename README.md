# WorkSphere — WFH Intelligence

A Microsoft-authenticated manager workspace displaying real Graph profiles, reporting relationships, Teams presence and status messages. OpenAI Chat Completions interprets WFH declarations. No demo employee source or mock-data fallback is included.

## Setup

1. Run `npm install`.
2. Follow GRAPH_PERMISSIONS.md to register the Entra Web application, add delegated permissions and obtain consent.
3. Copy `.env.example` to `.env` and configure backend credentials plus your OpenAI model/key.
4. Run `npm run dev` and leave it running. This starts the authentication backend and frontend together, or reuses an already-running backend. Port 5173 is fixed to match the redirect URI. For separate terminals, use `npm run server` and `npm run dev:frontend`.
5. Open http://localhost:5173. The app checks your server session and shows Microsoft login. After sign-in, it opens My Team's WFH. An existing valid session opens the workspace directly.

The Web redirect URI is `http://localhost:5173/auth/callback`. Use localhost consistently. Never put backend secrets in VITE_ variables.

## Behavior

Every employee view requires a valid Microsoft session. Sign-out and session expiry return to login. Only the authenticated manager's direct/indirect reporting hierarchy is retrieved. KPI counts, profiles, presence and original messages come from Graph. AI classification confidence/explanation come from validated OpenAI responses. Missing credentials, permissions, Graph fields and AI failures have explicit states. Employee details open from the real directory. No hardcoded employee links remain.

Graph does not expose other employees' status-message publication/expiry timestamps. Relative date declarations are often unverified for today. WFH declarations do not verify physical location, attendance or productivity.

## Checks and deployment

`npm run build` checks TypeScript and builds the frontend. `npm test` runs backend security, hierarchy and classification checks. Test fixtures are isolated and never served.

Live Microsoft/OpenAI validation needs credentials and tenant consent. For a single-instance HTTPS deployment, build the supplied Dockerfile or run `npm run build` and `npm start` with `NODE_ENV=production`. Set `APP_ORIGIN` to the public HTTPS origin and `REDIRECT_URI` to its `/auth/callback` URL. Register that URL as a **Web** redirect URI in Microsoft Entra ID. Set all variables from `.env.example` on the host; never commit `.env` or put secrets in `VITE_` variables.

The current session and presence stores are in process memory. Use exactly one instance with no autoscaling for this pilot. A restart or redeploy signs users out and clears observed presence spans and notifications. Durable shared session and token storage are needed before scaling to multiple instances. See GRAPH_PERMISSIONS.md for privacy and data limits.
