/** Local invitations are shown once; no email delivery is configured. */
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { WorkspacePage } from './WorkspacePage.js';
type Member={id:string;email:string;role:string;is_active:number};
type Invite={id:string;email:string;expires_at:number;used_at:number|null};
type Read=<T>(path:string)=>Promise<T>;
type Write=<T>(path:string,data?:unknown)=>Promise<T>;
export function Team({read,write}:{read:Read;write:Write}){
 const [members,setMembers]=useState<Member[]|null>(null),[invites,setInvites]=useState<Invite[]>([]),[email,setEmail]=useState(''),[token,setToken]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const load=useCallback(async()=>{const r=await read<{users:Member[];invites:Invite[]}>('/team');setMembers(r.users);setInvites(r.invites);},[read]);
 useEffect(()=>{void load().catch(e=>setError(e instanceof Error?e.message:'Unable to load team.'));},[load]);
 // A failed response can hide a committed write; clear potentially stale lists
 // and require an explicit refresh before the owner can make another change.
 function markStale(){setMembers(null);setInvites([]);}
 async function retry(){setBusy(true);try{await load();setError('');}catch(e){setError(e instanceof Error?e.message:'Unable to load team.');}finally{setBusy(false);}}
 async function invite(e:FormEvent){
  e.preventDefault();if(busy||token||members===null)return;setBusy(true);setError('');
  try{
   const r=await write<{token:string}>('/team/invites',{email});setToken(r.token);setEmail('');
   try{await load();}catch{markStale();setError('Invitation created, but the team list did not refresh. Save the code, then refresh the list.');}
  }catch(e){markStale();setError(`${e instanceof Error?e.message:'Unable to create invitation.'} The outcome may be unknown. Refresh the list before retrying. An existing code cannot be recovered; revoke it before creating another.`);}
  finally{setBusy(false);}
 }
 async function changeAccess(path:string,action:string){
  setBusy(true);setError('');let saved=false;
  try{await write(path);saved=true;await load();}
  catch{markStale();setError(saved?`${action} completed, but the team list did not refresh. Refresh before making another change.`:`${action} could not be confirmed. Refresh the team list before retrying.`);}
  finally{setBusy(false);}
 }
 async function deactivate(id:string){if(!busy&&confirm('Deactivate this viewer and end their access?'))await changeAccess(`/team/members/${id}/deactivate`,'Deactivation');}
 async function revoke(id:string){if(!busy&&confirm('Revoke this invitation?'))await changeAccess(`/team/invites/${id}/revoke`,'Revocation');}
 return <WorkspacePage eyebrow="TEAM" title="Team access" description="Invite a read-only viewer to this workspace. Viewers can see all customer, project and billing information, but cannot make changes." steps={[{title:'Invite intentionally',description:'Create a one-time code and share it privately with the intended viewer.'},{title:'Stay in control',description:'Review invitations and deactivate viewer access when needed.'}]}><p className="notice">Local prototype only. No email is sent. Share an invitation code privately with its intended recipient; it expires after 24 hours and works once. Do not use real customer data.</p>{error&&<p className="error" role="alert">{error}</p>}<section className="panel"><h2>Invite a viewer</h2><form className="record-form" onSubmit={invite}><label>Invitee email<input type="email" required maxLength={254} value={email} onChange={e=>setEmail(e.target.value)}/></label><button className="primary" disabled={busy||!!token||members===null}>Create invitation</button></form>{token&&<div role="status"><p>Copy this code now; it will not be shown again. Send it privately with the invitee email. Save or share it before creating another invitation.</p><label>Invitation code<input readOnly value={token} onFocus={e=>e.currentTarget.select()}/></label><button type="button" className="secondary" onClick={()=>setToken('')}>I saved this code</button></div>}</section><section className="panel"><h2>Members</h2>{members===null?<><p>Unable to load team or loading…</p><button type="button" disabled={busy} onClick={()=>void retry()}>Refresh team</button></>:<div className="record-list">{members.map(m=><article className="record" key={m.id}><span>{m.email} · {m.role} · {m.is_active ? 'active' : 'deactivated'}</span>{m.role === 'viewer' && !!m.is_active && <button className="secondary" disabled={busy} onClick={()=>void deactivate(m.id)}>Deactivate</button>}</article>)}</div>}</section><section className="panel"><h2>Invitations</h2>{members===null?<p className="muted">Invitation list unavailable until the team is refreshed.</p>:invites.length===0?<p className="muted">No invitations yet.</p>:<div className="record-list">{invites.map(i=><article className="record" key={i.id}><div><strong>{i.email}</strong><p>{i.used_at?'Used or revoked':i.expires_at<=Date.now()?'Expired':`Expires ${new Date(i.expires_at).toLocaleString()}`}</p></div>{!i.used_at&&i.expires_at>Date.now()&&<button className="secondary" disabled={busy} onClick={()=>void revoke(i.id)}>Revoke</button>}</article>)}</div>}</section></WorkspacePage>;
}
