import { ServiceError } from './graph.mjs';

// Never return raw MSAL messages: they may contain request details or tokens.
export function publicError(error) {
  if (error instanceof ServiceError) return error;
  const codes = Array.isArray(error.errorCodes) ? error.errorCodes.map(String) : [];
  const aad = /AADSTS(\d+)/.exec(error.errorMessage || error.message || '')?.[1];
  if (aad) codes.push(aad);
  if (codes.includes('7000215') || codes.includes('7000222'))
    return new ServiceError(401, 'MICROSOFT_CLIENT_SECRET', 'Microsoft rejected the application secret or it has expired. Set CLIENT_SECRET to the secret Value (not Secret ID), restart the backend, and sign in again.');
  if (codes.includes('65001'))
    return new ServiceError(403, 'MICROSOFT_CONSENT', 'Microsoft consent is required. Ask your administrator to grant the configured delegated permissions, then sign in again.');
  if (codes.includes('50011'))
    return new ServiceError(400, 'MICROSOFT_REDIRECT', 'Microsoft rejected the redirect URI. Match REDIRECT_URI to the Web redirect registered in Entra.');
  if (codes.includes('9002326') || codes.includes('9002327'))
    return new ServiceError(400, 'MICROSOFT_PLATFORM', 'The redirect URI is registered for a SPA, but this app exchanges the code on its backend. Register http://localhost:5173/auth/callback under the Web platform in Entra, remove the same URI from SPA, then start a fresh sign-in.');
  if (codes.includes('700025'))
    return new ServiceError(400, 'MICROSOFT_PLATFORM', 'Microsoft treats this registration as a public client. Configure its callback under the Web platform for this confidential backend application, then start a fresh sign-in.');
  const networkCode=error.cause?.code||error.code;
  if (['EACCES','EPERM','ENOTFOUND','ECONNREFUSED','ETIMEDOUT','ECONNRESET','UNABLE_TO_VERIFY_LEAF_SIGNATURE'].includes(networkCode) || ['network_error','endpoints_resolution_error','post_request_failed','get_request_failed'].includes(error.errorCode))
    return new ServiceError(502,'MICROSOFT_NETWORK','The backend could not reach Microsoft identity. Check the server network access, proxy and certificate configuration, then start a fresh sign-in.');
  if (['invalid_grant','interaction_required'].includes(error.errorCode))
    return new ServiceError(401,'MICROSOFT_SIGN_IN_RETRY','The Microsoft sign-in code or session is no longer valid. Open the app and start a fresh sign-in.');
  if (error.errorCode === 'nonce_mismatch')
    return new ServiceError(401,'MICROSOFT_NONCE_MISMATCH','Microsoft sign-in security validation failed. Start a fresh sign-in from the app.');
  const numericCode = codes.find(code => /^\d{4,10}$/.test(code));
  if (numericCode)
    return new ServiceError(401, `MICROSOFT_AADSTS${numericCode}`, `Microsoft rejected sign-in (AADSTS${numericCode}). Share this error identifier to diagnose the application configuration; do not share the callback URL.`);
  return new ServiceError(502,'CONNECTION_ERROR','Connection failed. Check backend configuration and try again. No results were substituted.');
}

// Log identifiers and local source positions only, never the exception message,
// request URL, authorization code, token response, or MSAL request details.
export function errorDiagnostics(error) {
  return {
    type: ['TypeError', 'ReferenceError', 'RangeError', 'Error', 'ServerError', 'ClientAuthError', 'InteractionRequiredAuthError'].includes(error?.constructor?.name) ? error.constructor.name : 'OtherError',
    aadCodes: [...String(error?.errorMessage || error?.message || '').matchAll(/AADSTS(\d{4,10})/g)].map(match => match[1]),
    source: String(error?.stack || '').split('\n').slice(1).map(line => /(?:server|msal-node|msal-common)[/\\][\w./\\-]+:\d+:\d+/.exec(line)?.[0]).filter(Boolean).slice(0, 4),
  };
}
