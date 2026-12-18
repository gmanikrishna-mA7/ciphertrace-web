import { ProfilePage, HelpPage } from "../features/workspace/AccountPages";
import { AuditLogsPage } from "../features/workspace/AuditLogsPage";
import { Dashboard } from "../features/workspace/Dashboard";
import { InvitationSetup } from '../auth/InvitationSetup';
import { useMemo } from 'react';
import { liveLogin } from '../auth/liveLogin';
import { LoginPage } from '../auth/LoginPage';
import { WorkspacePage } from '../features/workspace/WorkspacePage';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ManifestoPage } from '../features/manifesto/ManifestoPage';
import { InvitationPage } from '../auth/InvitationPage';
import { OwnerDocumentPage, OwnerDocumentsPage, UploadPage } from '../features/workspace/OwnerPages';
import { RecipientAccessLinkPage, RecipientDocumentsPage, SessionStatusPage } from '../features/workspace/RecipientPages';
import { AdminPage, CasePage, InvestigationsPage, VerificationReportPage } from '../features/workspace/AdminInvestigatorPages';
import { DeviceKeysPage } from '../features/workspace/signing';
import { RoleScreen, SessionBoundary } from './SessionBoundary';

export function AppRoutes() {
  const gateway = useMemo(() => liveLogin(window.location.origin), []);
  return <Routes>
    <Route path="/" element={<ManifestoPage />} />
    <Route path="/login" element={<LoginPage gateway={gateway} />} />
    <Route path="/activate/administrator" element={<InvitationSetup key="admin" administrator />} />
    <Route path="/invite/verify" element={<InvitationSetup />} />
    <Route path="/invite" element={<InvitationPage gateway={gateway && { begin: gateway.begin, verify: gateway.enrol }} />} />
    <Route path="/app" element={<Navigate replace to="/workspace" />} />
    <Route element={<SessionBoundary />}>
      <Route path="/workspace" element={<WorkspacePage />} />
      <Route path="/dashboard" element={<Dashboard />} />
      <Route path="/audit-logs" element={<AuditLogsPage />} />
      <Route path="/profile" element={<ProfilePage />} />
      <Route path="/help" element={<HelpPage />} />
      <Route path="/owner/upload" element={<RoleScreen role="owner"><UploadPage /></RoleScreen>} />
      <Route path="/owner/documents" element={<RoleScreen role="owner"><OwnerDocumentsPage /></RoleScreen>} />
      <Route path="/owner/documents/:id/:version" element={<RoleScreen role="owner"><OwnerDocumentPage /></RoleScreen>} />
      <Route path="/device-keys" element={<DeviceKeysPage />} />
      <Route path="/recipient/access/:id" element={<RoleScreen role="recipient"><RecipientAccessLinkPage /></RoleScreen>} />
      <Route path="/recipient/documents" element={<RoleScreen role="recipient"><RecipientDocumentsPage /></RoleScreen>} />
      <Route path="/recipient/documents/:id/:version" element={<RoleScreen role="recipient"><RecipientDocumentsPage /></RoleScreen>} />
      <Route path="/sessions/:id" element={<RoleScreen role="recipient"><SessionStatusPage /></RoleScreen>} />
      <Route path="/sessions/:id/view" element={<RoleScreen role="recipient"><SessionStatusPage viewer /></RoleScreen>} />
      <Route path="/admin/members" element={<RoleScreen role="admin"><AdminPage /></RoleScreen>} />
      <Route path="/investigate" element={<RoleScreen role="investigator"><InvestigationsPage /></RoleScreen>} />
      <Route path="/investigate/:caseId" element={<RoleScreen role="investigator"><CasePage /></RoleScreen>} />
      <Route path="/investigate/:caseId/reports/:reportId" element={<RoleScreen role="investigator"><VerificationReportPage /></RoleScreen>} />
    </Route>
    <Route path="*" element={<Navigate to="/" replace />} />
  </Routes>;
}

export function App() {
  return <BrowserRouter><AppRoutes /></BrowserRouter>;
}

export default App;
