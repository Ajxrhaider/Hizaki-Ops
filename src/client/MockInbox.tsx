/** Synthetic inbox only: message bodies are rendered as plain React text, never HTML. */
import { useCallback, useEffect, useState } from 'react';
import { WorkspacePage } from './WorkspacePage.js';
type Message={id:string;sender:string;subject:string;receivedAt:string;bodyText:string;workOrderId:string|null;revision:number};
type Order={id:string;title:string;category:string};
type Inbox={messages:Message[];workOrders:Order[]};
type Read=<T>(path:string)=>Promise<T>;
type Write=<T>(path:string,data?:unknown)=>Promise<T>;
export function MockInbox({read,write}:{read:Read;write:Write}){
 const [data,setData]=useState<Inbox|null>(null),[selected,setSelected]=useState(''),[order,setOrder]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const load=useCallback(async()=>{setData(await read<Inbox>('/mock-mail'));},[read]);
 useEffect(()=>{void load().catch(e=>setError(e instanceof Error?e.message:'Unable to load simulated inbox.'));},[load]);
 const message=data?.messages.find(m=>m.id===selected);
 // A refresh invalidates the prior selection so stale link choices cannot be submitted.
 async function refresh(){setError('');setBusy(true);setSelected('');setOrder('');setData(null);try{await load();}catch(e){setError(e instanceof Error?e.message:'Unable to load simulated inbox.');}finally{setBusy(false);}}
 async function link(){if(!message||busy)return;setError('');setBusy(true);try{await write(`/mock-mail/${message.id}/link`,{workOrderId:order||null,expectedRevision:message.revision});await load();}catch(e){setData(null);setError(e instanceof Error?`${e.message} Refresh to check the link.`:'Update not confirmed. Refresh to check the link.');}finally{setBusy(false);}}
 return <WorkspacePage eyebrow="COMMUNICATIONS" title="Simulated inbox" description="Explore synthetic messages and connect them to existing work orders." steps={[{title:'Review an example',description:'Messages are fictional and displayed as plain text.'},{title:'Link deliberately',description:'Associate an example with an existing work order when appropriate.'}]}>
 <p className="notice">Simulation only · owner access. No mailbox is connected, no email is sent or received, and no credentials are requested. Message linking changes local test data; use synthetic data only.</p>
 {error&&<p role="alert" className="error">{error}</p>}
 <section className="panel"><div className="list-head"><h2>Example messages</h2><button type="button" className="secondary" disabled={busy} onClick={()=>void refresh()}>Refresh</button></div>
 {!data?<p>{error?'Inbox unavailable. Use Refresh to retry.':'Loading simulated inbox…'}</p>:<div className="record-list">{data.messages.map(m=><article className="record" key={m.id}><div><strong>{m.subject}</strong><p>{m.sender} · {m.receivedAt} · {m.workOrderId?'Linked':'Not linked'}</p></div><button type="button" className="secondary" aria-label={`Open ${m.subject}`} disabled={busy} onClick={()=>{setSelected(m.id);setOrder(m.workOrderId??'');}}>Read example</button></article>)}</div>}</section>
 {message&&<section className="panel" aria-labelledby="mock-subject"><p className="eyebrow">SYNTHETIC MESSAGE</p><h2 id="mock-subject">{message.subject}</h2><p className="muted">From {message.sender} · {message.receivedAt}</p><p className="mock-mail-body">{message.bodyText}</p><h3>Manual work-order link</h3><p className="muted">Linking does not create a request or send a message. Requests cannot yet be linked here.</p><label>Work order<select disabled={busy} value={order} onChange={e=>setOrder(e.target.value)}><option value="">No work order</option>{data?.workOrders.map(o=><option key={o.id} value={o.id}>{o.title} · {o.category}</option>)}</select></label>{data?.workOrders.length===0&&<p className="muted">Create an engagement and work order first.</p>}<button type="button" className="primary" disabled={busy||order===(message.workOrderId??'')} onClick={()=>void link()}>Save link</button></section>}
 </WorkspacePage>;
}
