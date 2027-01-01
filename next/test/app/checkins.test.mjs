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
import { wellbeingWeek, wellbeingWeeks, wellbeingHistory, saveWellbeing } from '../../js/calc/checkins.js';
test('weekly check-in follows Saturday–Friday, including year boundaries',()=>{
  assert.equal(wellbeingWeek('2027-01-01'),'2026-12-26');
  assert.equal(wellbeingWeek('2027-01-02'),'2027-01-02');
  assert.equal(wellbeingWeeks({weeks:{}},'2027-01-01').length,12);
  assert.equal(wellbeingWeeks({weeks:{}},'2027-01-01')[0],'2026-12-26');
});
test('weekly wellbeing preserves the existing weekly plan and updates only one row',()=>{
  const S=fromRecords([{col:'weeks',id:'2026-12-26',data:{start:'2026-12-26',priorities:['One'],setOn:'2026-12-25'}},{col:'days',id:'2027-01-01',data:{checked:true,xp:{mind:15}}}]);
  const before=snapshot(S);
  saveWellbeing(S,'2026-12-26',{sleep:'Mixed',energy:'Steady',note:'A busy week'},100);
  saveWellbeing(S,'2026-12-26',{sleep:'Restful',note:'Updated'},200);
  assert.equal(S.weeks['2026-12-26'].wellbeing.sleep,'Restful');
  assert.deepEqual(S.weeks['2026-12-26'].priorities,['One']);
  assert.equal(S.weeks['2026-12-26'].setOn,'2026-12-25');
  assert.equal(wellbeingHistory(S).length,1);
  assert.deepEqual(diff(before,S).removes,[]);
  assert.deepEqual(diff(before,S).puts.map(r=>[r.col,r.id]),[['weeks','2026-12-26']]);
  assert.deepEqual(S.days['2027-01-01'].xp,{mind:15});
});
test('weekly history includes older entries without changing the current week',()=>{
  const S={weeks:{}};
  saveWellbeing(S,'2025-01-04',{mood:'Mixed'},1);
  saveWellbeing(S,'2026-12-26',{recovery:'Enough rest'},2);
  assert.equal(wellbeingHistory(S)[0][0],'2026-12-26');
  assert.ok(wellbeingWeeks(S,'2027-01-01').includes('2025-01-04'));
});
test('blank or invalid weekly submissions do not create a record',()=>{
  const S={weeks:{}};
  assert.throws(()=>saveWellbeing(S,'2026-12-26',{}));
  assert.throws(()=>saveWellbeing(S,'2026-12-26',{sleep:'other'}));
  assert.throws(()=>saveWellbeing(S,'2026-12-27',{sleep:'Mixed'}));
  assert.deepEqual(S.weeks,{});
});
