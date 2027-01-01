import test from 'node:test';
import assert from 'node:assert/strict';
import { morningDates, parseMorning, saveMorning } from '../../js/calc/checkins.js';
import { fromRecords, snapshot, diff } from '../../js/core/records.js';
test('wake day and previous calendar day cross month/year correctly', () => {
  assert.deepEqual(morningDates('2027-01-01'), {wake:'2027-01-01', steps:'2026-12-31'});
  assert.equal(morningDates('2028-03-01').steps, '2028-02-29');
});
test('morning save preserves old rows and all unrelated fields, including evening completion', () => {
  const S = fromRecords([
    {col:'days',id:'2026-12-31',data:{checked:true, xp:{mind:15}, spends:[{a:10}], note:'yesterday'}},
    {col:'days',id:'2027-01-01',data:{checked:true, xp:{mind:15}, water:3}}
  ]);
  const before = snapshot(S);
  saveMorning(S, '2027-01-01', parseMorning({sleep:'7.5',steps:'5000',rhr:'70'}), 123);
  assert.equal(S.days['2026-12-31'].steps,5000);
  assert.equal(S.days['2027-01-01'].steps,undefined);
  assert.equal(S.days['2027-01-01'].sleep,7.5);
  assert.equal(S.days['2027-01-01'].rhr,70);
  assert.equal(S.days['2027-01-01'].morningChecked,true);
  assert.equal(S.days['2027-01-01'].checked,true);
  assert.equal(S.days['2027-01-01'].water,3);
  assert.deepEqual(S.days['2026-12-31'].spends,[{a:10}]);
  assert.equal(S.days['2026-12-31'].note,'yesterday');
  assert.equal(diff(before,S).puts.length,2);
  assert.deepEqual(diff(before,S).removes,[]);
});
test('editing a morning entry cannot double XP; zero steps is a valid reading',()=>{
  const S={days:{}};
  saveMorning(S,'2027-01-01',parseMorning({sleep:'8',steps:'0'}));
  saveMorning(S,'2027-01-01',parseMorning({sleep:'7',steps:'120'}));
  assert.equal(S.days['2026-12-31'].xp.body,5);
  assert.equal(S.days['2027-01-01'].xp.body,5);
  assert.equal(S.days['2027-01-01'].checked,undefined);
});
test('optional blank fields leave existing readings unchanged and never create yesterday unnecessarily',()=>{
  const S={days:{}};
  saveMorning(S,'2027-01-01',parseMorning({sleep:'7'}));
  saveMorning(S,'2027-01-01',parseMorning({}));
  assert.equal(S.days['2027-01-01'].sleep,7);
  assert.equal(S.days['2026-12-31'],undefined);
  assert.deepEqual(parseMorning({}),{sleep:null,steps:null,rhr:null});
});
test('invalid or nonfinite readings are rejected',()=>{
  for(const fields of [{sleep:'-1'},{sleep:'Infinity'},{steps:'12.5'},{steps:'abc'},{rhr:'NaN'}]) assert.ok(parseMorning(fields).error);
});
