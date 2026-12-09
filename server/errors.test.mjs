import { test } from 'node:test';
import assert from 'node:assert/strict';
import { publicError, errorDiagnostics } from './errors.mjs';
test('SPA callbacks explain the required Web registration',()=>{
  assert.equal(publicError({errorMessage:'AADSTS9002327 private details'}).code,'MICROSOFT_PLATFORM');
});
test('diagnostics do not expose error messages or callback codes',()=>{
  const secret='private-authorization-code';
  const error=new TypeError(secret);
  assert.ok(!JSON.stringify(errorDiagnostics(error)).includes(secret));
  assert.equal(publicError({message:'AADSTS123456 '+secret}).code,'MICROSOFT_AADSTS123456');
});
test('network failures give actionable errors without leaking details',()=>{
  const error=publicError({errorCode:'network_error',message:'sensitive authorization code'});
  assert.equal(error.code,'MICROSOFT_NETWORK');
  assert.ok(!error.message.includes('sensitive'));
});
test('invalid secret and expired authorization code are distinguished',()=>{
  assert.equal(publicError({errorMessage:'AADSTS7000215 private details'}).code,'MICROSOFT_CLIENT_SECRET');
  assert.equal(publicError({errorCode:'invalid_grant'}).code,'MICROSOFT_SIGN_IN_RETRY');
});
