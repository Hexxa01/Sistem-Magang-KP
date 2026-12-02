import assert from 'node:assert/strict';
import test from 'node:test';
import {conflictingVisits} from '../apps/web/app/trip-planner/schedule';

test('WIB schedule detects overlapping visits across midnight and accepts touching endpoints',()=>{
  const night={visit_time:'23:50',duration_minutes:60};
  const early={visit_time:'00:10',duration_minutes:15};
  const nested={visit_time:'00:20',duration_minutes:5};
  const after={visit_time:'00:50',duration_minutes:20};
  const conflicts=conflictingVisits([
    {date:'2027-01-01',items:[after,early,nested]},
    {date:'2026-12-31',items:[night]}
  ]);
  assert.deepEqual(conflicts,new Set([night,early,nested]));
});
