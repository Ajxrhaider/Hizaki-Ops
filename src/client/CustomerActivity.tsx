/** Customer notes and follow-ups are local prototype records, not reminders. */
import { useCallback, useEffect, useState, type FormEvent } from 'react';

type Note = { id:string; body:string; created_at:string };
type Followup = { id:string; title:string; due_date:string|null; status:'open'|'completed'; created_at:string };
type Activity = { notes:Note[]; followups:Followup[] };
type Read = <T>(path:string)=>Promise<T>;
type Write = <T>(path:string,data?:unknown)=>Promise<T>;
export function CustomerActivity({id,name,read,write,canWrite,close}:{id:string;name:string;read:Read;write:Write;canWrite:boolean;close:()=>void}) {
 const [data,setData]=useState<Activity|null>(null),[note,setNote]=useState(''),[title,setTitle]=useState(''),[dueDate,setDueDate]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const load=useCallback(async()=>{setData(await read<Activity>(`/customers/${id}/activity`));},[id,read]);
 useEffect(()=>{void load().catch(e=>setError(e instanceof Error?e.message:'Unable to load customer activity.'));},[load]);
 async function add(e:FormEvent,kind:'notes'|'followups'){
  e.preventDefault();if(busy)return;setBusy(true);setError('');let saved=false;
  try{await write(`/customers/${id}/${kind}`,kind==='notes'?{body:note}:{title,dueDate:dueDate||null});saved=true;if(kind==='notes')setNote('');else{setTitle('');setDueDate('');}await load();}
  catch(e){setData(null);setError(saved?'Saved, but activity could not refresh. Retry loading before adding it again.':e instanceof Error?e.message:'Unable to save.');}
  finally{setBusy(false);}
 }
 // Discard stale activity after uncertain writes and require an explicit reload.
 async function changeStatus(followupId:string,action:'complete'|'reopen'){
  if(busy||!confirm(action==='complete'?'Mark this follow-up complete?':'Reopen this follow-up?'))return;
  setBusy(true);setError('');let saved=false;
  try{await write(`/customers/${id}/followups/${followupId}/${action}`);saved=true;await load();}
  catch(e){setData(null);setError(saved?'Follow-up updated, but activity could not refresh. Retry activity before taking another action.':e instanceof Error?`${e.message} Retry activity to check the latest state.`:'Update not confirmed. Retry activity to check the latest state.');}
  finally{setBusy(false);}
 }

 return <section className="panel customer-activity" aria-labelledby="customer-activity-title"><div className="list-head"><div><p className="eyebrow">CUSTOMER / ACTIVITY</p><h2 id="customer-activity-title">{name}</h2></div><button type="button" className="secondary" onClick={close}>Close details</button></div><p className="muted">Notes and follow-ups are visible to workspace viewers. Use synthetic data only. Dates do not send reminders.</p>{error&&<p className="error" role="alert">{error}</p>}{!data?<><p>Customer activity unavailable or loading.</p>{error&&<button type="button" className="secondary" onClick={()=>{setError('');void load().catch(e=>setError(e.message));}}>Retry activity</button>}</>:<>
 <div className="activity-section"><h3>Follow-ups</h3>{data.followups.length===0?<p className="muted">No follow-ups yet.</p>:<div className="record-list">{data.followups.map(f=><article className="record" key={f.id}><div><strong>{f.title}</strong><p>{f.due_date?`Due ${f.due_date}`:'No due date'} · {f.status}</p></div>{canWrite&&<button type="button" className="secondary" aria-label={`${f.status==='open'?'Complete':'Reopen'}: ${f.title}`} disabled={busy} onClick={()=>void changeStatus(f.id,f.status==='open'?'complete':'reopen')}>{f.status==='open'?'Complete follow-up':'Reopen follow-up'}</button>}</article>)}</div>}{canWrite&&<form className="activity-form" onSubmit={e=>void add(e,'followups')}><label>Follow-up title<input required maxLength={160} value={title} onChange={e=>setTitle(e.target.value)} /></label><label>Due date (optional)<input type="date" value={dueDate} onChange={e=>setDueDate(e.target.value)} /></label><button className="primary" disabled={busy}>{busy?'Saving…':'Add follow-up'}</button></form>}</div>
 <div className="activity-section"><h3>Notes</h3>{data.notes.length===0?<p className="muted">No notes yet.</p>:<div className="record-list">{data.notes.map(n=><article className="record customer-note" key={n.id}><p>{n.body}</p><small>{n.created_at} UTC</small></article>)}</div>}{canWrite&&<form className="activity-form" onSubmit={e=>void add(e,'notes')}><label>New note<textarea required maxLength={2000} rows={3} value={note} onChange={e=>setNote(e.target.value)} /></label><button className="primary" disabled={busy}>{busy?'Saving…':'Add note'}</button></form>}</div></>}</section>;
}
