// Generic, opt-in career exploration templates. No private CV, salary, schedule or employer data.
import { addDays } from '../core/time.js';
export const FIELDS = [
  {id:'erp',name:'ERP & functional consulting',focus:'Business processes, requirements and system configuration',case:'Map a fictional order-to-cash process and write three test cases.'},
  {id:'supply',name:'Supply chain & planning',focus:'Inventory, forecasting, capacity and process measures',case:'Use a fictional stock table to explain a reorder decision.'},
  {id:'management',name:'Management trainee',focus:'Operations, leadership, communication and problem solving',case:'Prepare a short explanation of an imaginary branch performance problem.'},
  {id:'banking',name:'Banking & credit analysis',focus:'Operations, financial statements and qualitative risk concepts',case:'Summarize fictional company information and questions for a supervised case discussion.'},
  {id:'procurement',name:'Procurement & strategic sourcing',focus:'Supplier evaluation, process controls and negotiation fundamentals',case:'Make a fictional supplier comparison with transparent criteria.'},
  {id:'fintech',name:'Fintech operations',focus:'Payment operations, reconciliation and customer experience',case:'Map a fictional reconciliation exception and propose a resolution workflow.'}
];
export const STEPS = [
  ['Research the role','Read sample job descriptions and record recurring requirements.'],
  ['Audit your skills','Identify what you already know and one skill to learn.'],
  ['Practice interview answers','Prepare examples and rehearse a concise answer.'],
  ['Complete a sample case','Use fictional or authorized public data only.'],
  ['Create portfolio evidence','Summarize the case, what you learned and next steps.']
];
export const CHECKLIST = ['CV reviewed','Certificates checked','Portfolio examples ready','Interview notes reviewed','Application requirements checked'];
export const FIELD_BY_ID = Object.fromEntries(FIELDS.map(f=>[f.id,f]));
const record = (S,id) => S.careerPrep?.[id] || {};
export const prepTaskId = (id,i) => 'career-prep-'+id+'-'+i;
export function stepDone(S,id,i){
  const r=record(S,id), t0=S.tasks?.[prepTaskId(id,i)], t=t0&&!t0.deleted?t0:null;
  return t ? !!t.done && !t.dropped : !!r['done'+i];
}
export function fieldProgress(S,id){ const n=STEPS.filter((_,i)=>stepDone(S,id,i)).length; return {n,total:STEPS.length,ratio:n/STEPS.length}; }
export function setPrepStep(S,id,i,done,date){
  const pt=S.tasks?.[prepTaskId(id,i)]; if(!FIELD_BY_ID[id]||!STEPS[i]||(pt&&!pt.deleted))return false;
  const map=S.careerPrep ||= {}; const r=map[id] ||= {kind:'field'};
  r['done'+i]=!!done; r['date'+i]=done?date:null; return true;
}
export function prepTask(S,id,i,date,created=Date.now()){
  const f=FIELD_BY_ID[id], step=STEPS[i]; if(!f||!step||!date)return false;
  const key=prepTaskId(id,i), tasks=S.tasks ||= {};
  // A deleted step task is replaced by a fresh one (the old one is already out of every count and its XP taken back).
  if((tasks[key]&&!tasks[key].deleted)||stepDone(S,id,i))return false;
  tasks[key]={title:f.name+': '+step[0],description:i===3?f.case:step[1],space:'personal',area:'career',date,first:date,created,main:false,second:false,done:false,priority:'normal',status:'open',project:'',reminder:'',remindOn:''};
  return true;
}
export function explorationDates(start){return FIELDS.map((f,i)=>({id:f.id,date:addDays(start,i)}));}
export function setExploration(S,start){const map=S.careerPrep ||= {}; const settings=map.settings ||= {kind:'settings'}; settings.start=start; return explorationDates(start);}
export function chooseField(S,id,date){ if(!FIELD_BY_ID[id])return false; const m=S.careerPrep ||= {}; m.settings={...(m.settings||{}),kind:'settings',selected:id,chosenOn:date}; return true; }
export function setCareerEntry(S,collection,value){ if(!['learning','careerItems','timeline'].includes(collection)||!value?.id)return false; const rows=S[collection] ||= []; const i=rows.findIndex(x=>x.id===value.id); if(i>=0)rows[i]={...rows[i],...value};else rows.push(value);return true; }
export const clampProgress = n => Number.isFinite(+n)?Math.min(1,Math.max(0,+n)):0;
