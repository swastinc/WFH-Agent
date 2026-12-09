import {test} from 'node:test';
import assert from 'node:assert/strict';
import {presenceSpans} from './presence-spans.mjs';
const point=(time,presence)=>({observedAt:time,presence});
test('counts sampled intervals, excludes gaps and does not extrapolate latest status',()=>{
 const r=presenceSpans([point('2026-12-08T04:00:00Z','Available'),point('2026-12-08T04:01:00Z','Away'),point('2026-12-08T04:03:00Z','Offline'),point('2026-12-08T04:20:00Z','Available')],'Asia/Kolkata',Date.parse('2026-12-08T04:30:00Z'));
 assert.equal(r.availableSeconds,60);assert.equal(r.awaySeconds,120);assert.equal(r.untrackedSeconds,1020);
});
test('clips intervals at local midnight and ignores future records',()=>{
 const r=presenceSpans([point('2026-12-07T18:29:00Z','Available'),point('2026-12-07T18:31:00Z','Away'),point('2026-12-09T00:00:00Z','Away')],'Asia/Kolkata',Date.parse('2026-12-07T18:32:00Z'));
 assert.equal(r.date,'2026-12-08');assert.equal(r.availableSeconds,60);assert.equal(r.awaySeconds,0);
});
