/** A shared editorial-style page frame keeps workspace tools consistent. */
import type { ReactNode } from 'react';
type Step = { title: string; description: string };
export function WorkspacePage({ eyebrow, title, description, steps, children }: {
  eyebrow: string; title: string; description: string; steps: Step[]; children: ReactNode;
}) {
  const lastSpace = title.lastIndexOf(' ');
  return <div className="workspace-page">
    <header className="workspace-intro">
      <p className="eyebrow">HIZAKI OPS / {eyebrow}</p>
      <h1>{lastSpace < 0 ? title : <>{title.slice(0,lastSpace)} <span>{title.slice(lastSpace+1)}</span></>}</h1>
      <p className="workspace-description">{description}</p>
      <div className="workspace-notice"><strong>Local workspace</strong><p>Prototype for synthetic data only. Do not enter real customer or sensitive information.</p></div>
      <div className="workspace-steps">{steps.map((step,index)=><div className="workspace-step" key={step.title}><span>{String(index+1).padStart(2,'0')}</span><div><strong>{step.title}</strong><p>{step.description}</p></div></div>)}</div>
    </header>
    <div className="workspace-content">
      <div className="workspace-content-head"><div><p className="eyebrow">WORKSPACE / {eyebrow}</p><p className="workspace-content-subtitle">{title}</p></div><span className="workspace-status">LOCAL ONLY</span></div>
      <div className="workspace-content-body">{children}</div>
    </div>
  </div>;
}
