import { Icon } from './Icon';
import { NavLink } from 'react-router-dom';
import { useActiveMembership } from '../../app/SessionBoundary';

const destinations: Record<string, readonly (readonly [string, string, 'file' | 'upload' | 'cases' | 'people'])[]> = {
  owner: [['/owner/documents', 'Document library', 'file'], ['/owner/upload', 'Register PDF', 'upload']],
  admin: [['/admin/members', 'Invitations', 'people']],
  recipient: [['/recipient/documents', 'Assigned documents', 'file']],
  investigator: [['/investigate', 'Cases', 'cases']],
};

export function WorkspaceNav() {
  const membership = useActiveMembership();
  const links = destinations[membership.role] ?? [];
  return <nav className="ct-workspace-nav" aria-label="Workspace navigation">
    <NavLink to="/workspace" end><Icon name="home" />Home</NavLink>
    <NavLink to="/dashboard"><Icon name="layers" />Dashboard</NavLink>
    {links.map(([to, label, icon]) => <NavLink key={to} to={to}><Icon name={icon} />{label}</NavLink>)}
    <NavLink to="/device-keys"><Icon name="key" />Device keys</NavLink>
    <NavLink to="/profile"><Icon name="profile" />My profile</NavLink>
    <NavLink to="/help"><Icon name="help" />Help</NavLink>
  </nav>;
}
