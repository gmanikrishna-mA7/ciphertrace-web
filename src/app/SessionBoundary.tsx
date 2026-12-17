import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { canSelectMembership, readSession, selectMembership } from '../auth/liveLogin';
import { Link, Navigate, Outlet, useLocation, useOutletContext } from 'react-router-dom';
import { ApiError } from '../api/client';
import { accessReturn } from '../auth/accessReturn';

import { roles, uuid } from '../api/workflows';
export { uuid } from '../api/workflows';

type Membership = {
  id: string;
  organization_name: string;
  organization_id: string;
  role: string;
  clearance: number;
};

type ActiveMembership = Membership & { userId: string; choices: Membership[] };

export function useActiveMembership() {
  return useOutletContext<ActiveMembership>();
}

export function RoleScreen({ role, children }: { role: string; children: React.ReactNode }) {
  const membership = useActiveMembership();
  if (membership.role === role) return children;
  return <main className="workspace ct-shell desk-state"><h1>Access unavailable</h1>
    <p>Your active organisation role cannot open this screen.</p>
    <Link to="/workspace">Return to workspace</Link>
  </main>;
}

export function MembershipPicker({ choices, refresh }: { choices: Membership[]; refresh: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  async function choose(id: string) {
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError('');
    try {
      await selectMembership(id, controller.signal);
      if (!controller.signal.aborted) refresh();
    } catch {
      if (!controller.signal.aborted) {
        setBusy(false);
        setError('Could not open this organisation. Try again or sign in again.');
      }
    }
  }
  return <main className="workspace ct-shell desk-state"><h1>Choose your organisation</h1>
    {canSelectMembership() && choices.map(m => <button key={m.id} disabled={busy}
      onClick={() => void choose(m.id)}>{m.organization_name}</button>)}
    {!canSelectMembership() && <p>Sign in again to select an organisation.</p>}
    <p role="status">{busy ? 'Checking membership…' : error}</p><Link to="/login">Sign in again</Link>
  </main>;
}

function SessionCheck({ protectedContent }: { protectedContent: boolean }) {
  const location = useLocation();
  const [state, setState] = useState<'checking' | 'choose' | 'ready' | 'signed-out' | 'unavailable'>('checking');
  const [membership, setMembership] = useState<ActiveMembership>();
  const [choices, setChoices] = useState<Membership[]>([]);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active: AbortController | undefined;
    function check() {
      active?.abort();
      const controller = new AbortController();
      active = controller;
      if (document.visibilityState === 'hidden') {
        if (protectedContent) setState('checking');
        return;
      }
      setState('checking');
      readSession(controller.signal).then(me => {
        if (!me || typeof me.user_id !== 'string' || !uuid.test(me.user_id) || !Array.isArray(me.memberships)) {
          throw new Error('Invalid session');
        }
        const memberships: Membership[] = me.memberships;
        if (!memberships.length || !memberships.every(m => m && typeof m.id === 'string' && uuid.test(m.id) &&
          typeof m.organization_name === 'string' && typeof m.organization_id === 'string' && uuid.test(m.organization_id) &&
          roles.some(role => role === m.role) &&
          Number.isInteger(m.clearance) && m.clearance >= 0 && m.clearance <= 3))
          throw new Error('Invalid memberships');
        if (controller.signal.aborted) return;
        if (me.active_membership_id === null) {
          setChoices(memberships);
          setState('choose');
        } else {
          const selected = memberships.find(m => m.id === me.active_membership_id);
          if (!selected) throw new Error('Invalid active membership');
          setMembership({ ...selected, userId: me.user_id, choices: memberships });
          setState('ready');
        }
      }).catch(error => {
        if (!controller.signal.aborted) setState(error instanceof ApiError && error.status === 401 ? 'signed-out' : 'unavailable');
      });
    }
    check();
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    window.addEventListener('pageshow', check);
    function expired() {
      active?.abort();
      setState('signed-out');
    }
    window.addEventListener('ciphertrace-session-expired', expired);
    return () => {
      active?.abort();
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
      window.removeEventListener('pageshow', check);
      window.removeEventListener('ciphertrace-session-expired', expired);
    };
  }, [attempt, protectedContent]);
  if (state === 'signed-out') {
    const next = accessReturn(location.pathname);
    return <Navigate replace to="/login" state={next ? { next } : undefined} />;
  }
  if (state === 'choose') return <MembershipPicker choices={choices} refresh={() => setAttempt(n => n + 1)} />;
  const ready = state === 'ready' && membership;
  return <>
    {membership && (ready || !protectedContent) &&
      <div inert={!ready} hidden={!ready}>
        <Outlet key={membership.userId + '/' + membership.id + '/' + membership.organization_id + '/' + membership.role} context={membership} />
      </div>}
    {!ready && <main className="workspace ct-shell desk-state"><p role="status">{state === 'checking' ? 'Checking your session…' : 'Your session could not be verified.'}</p>
      {state === 'unavailable' && <button onClick={() => setAttempt(n => n + 1)}>Try again</button>}</main>}
  </>;
}

// Remember only the last dashboard entry in memory, never session data or API results.
type Search = { scope: string; filter: string; facet: string };
const OverviewSearch = createContext<[Search | undefined, (next: Search) => void] | null>(null);

export function useOverviewSearch() {
  const state = useContext(OverviewSearch);
  const member = useActiveMembership();
  const location = useLocation();
  if (!state) throw new Error('Dashboard requires an active session.');
  const scope = [location.key, member.userId, member.organization_id, member.id, member.role].join('/');
  const current = state[0]?.scope === scope ? state[0] : { scope, filter: '', facet: '' };
  return {
    ...current,
    setFilter: (filter: string) => state[1]({ ...current, filter }),
    setFacet: (facet: string) => state[1]({ ...current, facet }),
  };
}

export function SessionBoundary() {
  const search = useState<Search>();
  const location = useLocation();
  const protectedContent = location.pathname.startsWith('/sessions/') || Boolean(accessReturn(location.pathname));
  return <OverviewSearch.Provider value={search}>
    <SessionCheck key={location.key} protectedContent={protectedContent} />
  </OverviewSearch.Provider>;
}
