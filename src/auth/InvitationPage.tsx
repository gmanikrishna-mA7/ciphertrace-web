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
            <h3>Invited to join?</h3>
            <p>Have your invitation ID, identity code and separate redemption code ready. You’ll create your password and register this browser.</p>
            {gateway && <Link className="sv-submit" to="/invite/verify">I have invitation codes</Link>}
          </div>
          <div className="invite-return">
            <h3>Already given a password?</h3>
            <p>Use this option only if your administrator asked you to register an authenticator for an existing account.</p>
            {gateway && <Link className="sv-link" to="/invite" state={{enrol:true}}>Set up my authenticator</Link>}
          </div>
          <Link className="sv-link" to="/login">Back to sign in</Link>
        </article>}
    </AuthLayout>
  );
}
