/** A local, read-only-by-default view of customer follow-ups; no notifications are sent. */
import { useCallback, useEffect, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { isOverdue, localCalendarDate } from '../domain/followups.js';
import { WorkspacePage } from './WorkspacePage.js';
type Followup={id:string;customer_id:string;customer:string;title:string;due_date:string|null;status:'open'|'completed'};
type Read=<T>(path:string)=>Promise<T>;
type Write=<T>(path:string,data?:unknown)=>Promise<T>;
type Filter='open'|'overdue'|'completed'|'all';
export function Followups({read,write,canWrite}:{read:Read;write:Write;canWrite:boolean}){
 const [items,setItems]=useState<Followup[]|null>(null),[filter,setFilter]=useState<Filter>('open'),[search,setSearch]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[today,setToday]=useState(()=>localCalendarDate(new Date()));
 const load=useCallback(async()=>{setItems(await read<Followup[]>('/followups'));},[read]);
 useEffect(()=>{void load().catch(e=>setError(e instanceof Error?e.message:'Unable to load follow-ups.'));},[load]);
 // Re-evaluate the local calendar while this page stays open across midnight.
 useEffect(()=>{const timer=window.setInterval(()=>setToday(localCalendarDate(new Date())),60_000);return()=>window.clearInterval(timer);},[]);
 async function refresh(){setBusy(true);setError('');try{await load();}catch(e){setError(e instanceof Error?e.message:'Unable to load follow-ups.');}finally{setBusy(false);}}
 async function complete(item:Followup){if(busy||!confirm(`Mark this follow-up complete?`))return;setBusy(true);setError('');let saved=false;try{await write(`/customers/${item.customer_id}/followups/${item.id}/complete`);saved=true;await load();}catch(e){if(saved)setItems(null);setError(saved?'Follow-up completed, but the list could not refresh. Refresh before taking another action.':e instanceof Error?`${e.message} Refresh to check the latest state.`:'Update not confirmed. Refresh to check the latest state.');}finally{setBusy(false);}}
 const filtered=items?.filter(item=>{
  const status=filter==='all'||(filter==='overdue'?isOverdue(item.status,item.due_date,today):item.status===filter);
  return status && [item.title,item.customer].some(value=>value.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));
 });
 return <WorkspacePage eyebrow="CUSTOMER CARE" title="Follow-ups" description="Keep customer conversations and next steps in one place." steps={[{title:'See what is open',description:'Review the next steps added to your customer records.'},{title:'Close the loop',description:'Open the customer or mark a follow-up complete when the work is done.'}]}>
  <p className="notice">Dates are calendar dates based on this device’s local clock. This page does not send reminders or notifications. Use synthetic data only.</p>
  {error&&<p className="error" role="alert">{error}</p>}
  <section className="panel"><div className="list-head"><div><p className="eyebrow">CUSTOMER / NEXT STEPS</p><h2>Follow-up queue</h2></div><button type="button" className="secondary" disabled={busy} onClick={()=>void refresh()}>Refresh</button></div>
   <p className="muted">Add follow-ups from a customer’s details. Filter and search the records loaded on this page.</p>
   <div className="followup-filters"><label>Show<select aria-label="Show follow-ups" value={filter} onChange={e=>setFilter(e.target.value as Filter)}><option value="open">Open</option><option value="overdue">Overdue</option><option value="completed">Completed</option><option value="all">All</option></select></label><label>Search follow-ups<input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Customer or follow-up" /></label></div>
   {items===null?<p className="muted">{error?'Follow-ups unavailable. Use Refresh to try again.':'Loading follow-ups…'}</p>:filtered?.length?<div className="record-list">{filtered.map(item=><article className="record followup-record" key={item.id}><div><strong>{item.title}</strong><p>{item.customer} · {item.due_date?`Due ${item.due_date}`:'No due date'} · {item.status}{isOverdue(item.status,item.due_date,today)?' · Overdue':''}</p></div><div className="record-actions"><NavLink className="secondary" to={`/customers?customerId=${encodeURIComponent(item.customer_id)}`}>View customer<span className="sr-only">: {item.customer}</span></NavLink>{canWrite&&item.status==='open'&&<button type="button" className="secondary" disabled={busy} onClick={()=>void complete(item)}>Complete<span className="sr-only">: {item.title}</span></button>}</div></article>)}</div>:<p className="muted">{search?'No matching follow-ups.':'No follow-ups in this view.'}</p>}
  </section>
 </WorkspacePage>;
}
