import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { canSelectMembership, endSession, selectMembership } from '../../auth/liveLogin';
import { useActiveMembership } from '../../app/SessionBoundary';
import './workspace.css';
import { usePreferences } from './Preferences';
import { useAction } from './action';

export const clearanceNames = ['Public', 'Internal', 'Confidential', 'Restricted'];

export type WorkspaceRole = 'owner' | 'admin' | 'recipient' | 'investigator';
export const roleViews = {
  owner: { title: 'Document owner', heading: 'Documents', action: 'Register a PDF', path: '/owner/documents' },
  admin: { title: 'Administrator', heading: 'Organisation members', action: 'Manage invitations', path: '/admin/members' },
  recipient: { title: 'Recipient', heading: 'Shared documents', action: 'Browse licences', path: '/recipient/documents' },
  investigator: { title: 'Investigator', heading: 'Investigations', action: 'Open case files', path: '/investigate' },
} as const;

export function Shell({children}: {children: React.ReactNode}) {
  const main = useRef<HTMLElement>(null);
  const guide = useRef<HTMLDialogElement>(null);
  const membership = useActiveMembership();
  const settings = useRef<HTMLDialogElement>(null);
  const { options, controls } = usePreferences(membership.role as WorkspaceRole);
  const navigate = useNavigate();
  const change = useAction();
  useEffect(() => {
    const previous = document.title;
    main.current?.focus({ preventScroll: true });
    document.title = roleViews[membership.role as WorkspaceRole].title + ' · CipherTrace';
    if (window.scrollY > 0) window.scrollTo({top: 0, behavior:'instant'});
    return () => { document.title = previous; };
  }, [membership.role]);
  const pending = useRef<AbortController | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState('');
  useEffect(() => () => pending.current?.abort(), []);
  async function signOut() {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setSigningOut(true);
    setSignOutError('');
    try {
      await endSession(controller.signal);
      if (!controller.signal.aborted) navigate('/login', { replace: true });
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error instanceof ApiError && error.status === 401) navigate('/login', { replace: true });
      else setSignOutError('Could not confirm sign-out. Try again.');
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setSigningOut(false);
    }
  }
  const view = roleViews[membership.role as WorkspaceRole];

  return (
    <div className="workspace ct-shell desk" data-role={membership.role} data-accent={options.accent}
      data-compact={options.compact} data-contrast={options.contrast} data-guide={options.guidance}>
      <a className="desk-skip" href="#work">Skip to work</a>
      <aside className="rail">
        <Link className="desk-mark" to="/workspace"><Icon name="trace"/>CipherTrace</Link>
        <div className="rail-org">
          {membership.choices.length > 1 && canSelectMembership() ? <label>Active organisation{' '}
          <select value={membership.id} disabled={change.busy || signingOut} onChange={event => {
            const id = event.target.value;
            void change.run(async signal => {
              await selectMembership(id, signal);
              if (!signal.aborted) navigate('/workspace', { replace: true });
            });
          }}>
            {membership.choices.map(choice => <option key={choice.id} value={choice.id}>{choice.organization_name} · {choice.role}</option>)}
          </select>
        </label> : <span>Active role</span>}
        <small>{view.title}</small></div>
        <nav aria-label="Workspace">
          <span className="rail-label">Workspace</span>
          <NavLink to="/workspace"><Icon name="home"/>Overview</NavLink>
          <NavLink to={view.path}><Icon name={membership.role as WorkspaceRole}/>{sections[membership.role as WorkspaceRole]}</NavLink>
          <NavLink aria-label="Open device keys" to="/device-keys"><Icon name="key"/>Device keys</NavLink>
          <NavLink to="/dashboard"><Icon name="chart"/>Dashboard</NavLink>
          <NavLink to="/audit-logs"><Icon name="audit"/>Audit logs</NavLink>
          <NavLink to="/profile"><Icon name="person"/>Profile</NavLink>
          <NavLink to="/help"><Icon name="guide"/>Help</NavLink>
        </nav>
        <div className="rail-tail">
          <button onClick={() => settings.current?.showModal()} title="Settings" aria-label="Settings"><Icon name="settings"/><span>Settings</span></button>
          <button title="Security guide" aria-label="Security guide" onClick={() => guide.current?.showModal()}><Icon name="guide"/><span>Security guide</span></button>
        {canSelectMembership()
          ? <button type="button" onClick={() => void signOut()} disabled={signingOut || change.busy}>
              <Icon name="exit"/>{signingOut ? 'Signing out…' : 'Sign out'}
            </button>
          : <Link to="/login">Sign in to restore session controls</Link>}
        </div>
      </aside>
      <div className="desk-body">
        <header className="desk-bar"><span><Icon name="org"/>{membership.organization_name}</span>
          <span title="Membership clearance"><Icon name="shield"/>{clearanceNames[membership.clearance]}</span></header>
        <main ref={main} id="work" className="workspace-content" tabIndex={-1}>
          {(signOutError || change.error) && <p role="alert">{signOutError || change.error}</p>}
          {children}
        </main>
      </div>
      <dialog className="preferences" ref={settings} aria-labelledby="preferences-title">
        <h2 id="preferences-title">Workspace settings</h2>
        <p>{view.title} · Applies to this role in this browser across accounts.</p>
        {controls}
        <button className="done" onClick={() => settings.current?.close()}>Done</button>
      </dialog>
      <dialog ref={guide} aria-labelledby="guide-title">
        <h2 id="guide-title">How a document travels</h2>
        <h3>01　Protect</h3><p>An owner signs a sharing policy. A recipient needs a valid licence and signs a request for a specific action.</p>
        <h3>02　Prove</h3><p>Gate 1 records permission before key release. Gate 2 records the processor’s signed commitment to the marked output before delivery. Open the request timeline to inspect the transaction references.</p>
        <h3>03　Trace</h3><p>An investigator can compare evidence with an assigned session. An exact match links the bytes to a session. It cannot establish who shared the file or why.</p>
        <p>Independent auditors verify exported evidence separately with a client certificate.</p>
        <button onClick={() => guide.current?.close()}>Close guide</button>
      </dialog>
    </div>
  );
}

const sections = { owner: 'Library', admin: 'Invitations', investigator: 'Case files', recipient: 'Licences' };
const paths = {
  chart: "M4 20h16M6 16v-4M12 16V4m6 12V8",
  audit: "M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2 M9 5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2 M9 12h6 M9 16h4",
  person: "M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 8 0 0 1 16 0",
  settings: 'M4 6h4m4 0h8M4 12h9m4 0h3M4 18h2m4 0h10 M12 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M17 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M10 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  download: 'M12 3v12m-5-5 5 5 5-5 M4 16v5h16v-5',
  eye: 'M2 12Q12 -3 22 12Q12 27 2 12Z M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  layers: 'M2 7l10-5 10 5-10 5z M2 12l10 5 10-5 M2 17l10 5 10-5',
  ready: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M8 12l3 3 5-6',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M12 7v5l3 2',
  alert: 'M12 3 2 20h20z M12 9v4m0 3v.1',
  archive: 'M3 4h18v5H3z M5 9v11h14V9 M10 13h4',
  trace: 'M20.31 7.2 12 2.4 3.69 7.2v9.6L12 21.6l8.31-4.8 M17.77 8.67 12 5.34 6.23 8.67v6.66L12 18.66l5.77-3.33 M15.22 10.14 12 8.28 8.78 10.14v3.72L12 15.72l3.22-1.86',
  home: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  owner: 'M3 5h7l3 3h8v12H3z M3 11h18',
  admin: 'M16 20v-2a6 6 0 0 0-12 0v2 M14 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M20 8v6 M17 11h6',
  recipient: 'M3 13l3-9h12l3 9v7H3z M3 13h5l2 3h4l2-3h5',
  investigator: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0 M15 15l6 6 M7 10h6',
  key: 'M21 8a5 5 0 1 0-9.5 2L3 18v3h4v-3h3v-2l4-4A5 5 0 0 0 21 8 M17 7h.1',
  exit: 'M10 4H4v16h6 M10 12h11 M16 7l5 5-5 5',
  guide: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M9 9a3 3 0 1 1 4 3l-1 1v1 M12 17h.1',
  shield: 'M12 2 4 5v6q0 6 8 11 8-5 8-11V5z M9 11l2 2 4-4',
  org: 'M3 21h18 M5 21V5l10-2v18 M15 9h4v12 M9 9h2 M9 13h2 M9 17h2',
  arrow: 'M4 12h16 M14 6l6 6-6 6',
};
export function Icon({name}: {name: keyof typeof paths}) {
  return <svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={name === 'trace' ? 1.25 : 1.65}
    strokeLinecap="round" strokeLinejoin="round" fill="none" aria-hidden="true"><path d={paths[name]}/></svg>;
}
