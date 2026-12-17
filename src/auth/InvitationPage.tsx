import { Link, useLocation } from 'react-router-dom';
import { LoginForm } from './LoginForm';
import type { LoginGateway } from './loginGateway';
import { AuthLayout } from './AuthLayout';

export function InvitationPage({ gateway }: { gateway?: LoginGateway }) {
  const { state } = useLocation();
  return (
    <AuthLayout headline={<>Access by<br /><em>invitation.</em></>}
      description="Join your organisation’s CipherTrace workspace.">
      {gateway && state?.enrol === true ? <LoginForm gateway={gateway} enrolment /> :
        <article className="sv-form invite-panel" aria-labelledby="invite-title">
          <h2 id="invite-title">Account setup</h2>
          <p className="wave-instruction">New here? Ask your organisation administrator for an invitation. You cannot register with an email alone.</p>
          {!gateway && <p className="sv-notice" role="status">Setup requires your organisation’s secure HTTPS link. This preview cannot accept passwords or codes.</p>}
          <div className="invite-return">
            <h3>Join an organization</h3>
            <p>For new members who have received an authorized invitation. Your administrator provides the ID. Wait for separate codes from the identity operator and the approving authority.</p>
            {gateway && <Link className="sv-submit" to="/invite/verify">I have invitation codes</Link>}
          </div>
          <div className="invite-return">
            <h3>Set up my authenticator</h3>
            <p>For existing authorized accounts that need to register their passkey or authentication device. Only existing Owners can use direct setup. Other roles should use their invitation or contact their identity operator for recovery.</p>
            {gateway && <Link className="sv-link" to="/invite" state={{enrol:true}}>Continue as an Owner</Link>}
          </div>
          <Link className="sv-link" to="/login">Back to sign in</Link>
        </article>}
    </AuthLayout>
  );
}
