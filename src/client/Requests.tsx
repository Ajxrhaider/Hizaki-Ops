import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { WorkspacePage } from './WorkspacePage.js';
type Entry = { id:string; requester_name:string; requester_email:string; subject:string; status:string };
type Read = <T>(path:string)=>Promise<T>;
type Write = <T>(path:string,data?:unknown)=>Promise<T>;
export function Requests({read,write,canWrite}:{read:Read;write:Write;canWrite:boolean}) {
 const [items,setItems]=useState<Entry[]|null>(null),[name,setName]=useState(''),[email,setEmail]=useState(''),[subject,setSubject]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[uncertain,setUncertain]=useState(false);
 const load=useCallback(async()=>setItems(await read<Entry[]>('/requests')),[read]);
 useEffect(()=>{void load().catch(()=>setError('Unable to load requests.'));},[load]);
 async function create(e:FormEvent){e.preventDefault();if(busy||uncertain)return;setBusy(true);setError('');try{await write('/requests',{requesterName:name,requesterEmail:email,subject});setName('');setEmail('');setSubject('');try{await load();}catch{setItems(null);setError('Request saved, but the list could not refresh. Reload to check it.');}}catch{setError('Save not confirmed. Refresh and check the list before trying again.');setUncertain(true);setItems(null);}finally{setBusy(false);}}
 return <WorkspacePage eyebrow="INTAKE" title="Service requests" description="Record a request before creating a customer or engagement." steps={[{title:'Capture the request',description:'Record the requester and what they need.'},{title:'Review separately',description:'Existing leads and customers are unchanged.'}]}>
 <p className="notice">Prototype only. Use synthetic data; requests do not yet convert to customers or engagements.</p>{error&&<p role="alert" className="error">{error}</p>}
 {canWrite&&<section className="panel"><h2>New request</h2><form className="record-form" onSubmit={create}><label>Requester name<input required maxLength={120} value={name} onChange={e=>setName(e.target.value)}/></label><label>Email<input required type="email" maxLength={254} value={email} onChange={e=>setEmail(e.target.value)}/></label><label>Subject<input required maxLength={160} value={subject} onChange={e=>setSubject(e.target.value)}/></label><button className="primary" disabled={busy||uncertain}>Save request</button></form></section>}
 <section className="panel"><div className="list-head"><h2>Requests</h2><button type="button" className="secondary" onClick={()=>void load().then(()=>{setError('');setUncertain(false);}).catch(()=>setError('Unable to load requests.'))}>Refresh</button></div>{items===null?<p>List unavailable or loading.</p>:items.length?<div className="record-list">{items.map(i=><article className="record" key={i.id}><div><strong>{i.subject}</strong><p>{i.requester_name} · {i.requester_email} · {i.status}</p></div></article>)}</div>:<p>No requests yet.</p>}</section></WorkspacePage>;
}
