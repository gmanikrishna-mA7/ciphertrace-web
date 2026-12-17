import { usePrivateForm } from './usePrivateForm';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ApiError } from '../api/client';
import { accessReturn } from './accessReturn';
import type { LoginGateway } from './loginGateway';

function failure(error: unknown, mfa: boolean) {
  if (error instanceof ApiError && error.status >= 500)
    return 'The authentication service is temporarily unavailable. Try again later or contact your administrator.';
  if (error instanceof ApiError && error.status === 429)
    return 'Too many attempts. Wait before trying again.';
  if (error instanceof ApiError && error.status === 410)
    return 'Your sign-in challenge expired. Start again.';
  if (error instanceof DOMException && error.name === 'NotAllowedError')
    return 'Verification was cancelled or no authenticator was available. Try again.';
  if (
    error instanceof Error &&
    error.message === 'Unexpected WebAuthn relying party'
  )
    return 'The authenticator configuration does not match this site. Contact your administrator.';
  if (error instanceof TypeError)
    return 'Could not reach the sign-in service. Check your connection and try again.';
  if (
    error instanceof Error &&
    [
      'Open CipherTrace at its configured HTTPS origin',
      'This browser cannot perform WebAuthn authentication',
      'This browser cannot store and use a device signing key',
      'This browser cannot read WebAuthn sign-in options',
    ].includes(error.message)
  )
    return error.message + '.';
  return mfa
    ? 'Verification could not be completed. Try again or restart sign-in.'
    : 'Could not sign in. Check your details and try again.';
}

export function LoginForm({ gateway, enrolment = false }: { gateway?: LoginGateway; enrolment?: boolean }) {
  const form = usePrivateForm();
  const navigate = useNavigate();
  const location = useLocation();
  const [registered, setRegistered] = useState(false);
  const [flow, setFlow] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [length, setLength] = useState(0);
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState('');
  const active = useRef<AbortController | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const changed = useRef(false);
  useEffect(() => () => active.current?.abort(), []);
  useEffect(() => {
    if (changed.current) title.current?.focus();
  }, [flow]);
  function restart() {
    active.current?.abort();
    active.current = null;
    setFlow(undefined);
    setBusy(false);
    setError('');
    setVisible(false);
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!gateway || active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setError('');
    try {
      if (flow) {
        await gateway.verify(flow, controller.signal);
        if (!controller.signal.aborted) {
          if (enrolment) setRegistered(true);
          else navigate(accessReturn(location.state?.next) ?? '/workspace', { replace: true });
        }
      } else {
        const email = e.currentTarget.elements.namedItem(
          'email',
        ) as HTMLInputElement;
        const password = e.currentTarget.elements.namedItem(
          'password',
        ) as HTMLInputElement;
        const pending = gateway.begin(
          email.value.trim(),
          password.value,
          controller.signal,
          enrolment,
        );
        setVisible(false);
        const id = await pending;
        password.value = '';
        setLength(0);
        if (!controller.signal.aborted) {
          changed.current = true;
          setFlow(id);
        }
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        if (!flow && !(err instanceof TypeError || (err instanceof ApiError && err.status >= 500))) {
          const input = form.current?.querySelector<HTMLInputElement>('input[name=password]');
          if (input) input.value = '';
          setLength(0);
        }
        if (err instanceof ApiError && [401, 410].includes(err.status))
          setFlow(undefined);
        setError(enrolment && flow && err instanceof ApiError && err.status === 403
          ? 'Enrolment requires current operator approval. Contact your identity operator and retry.'
          : enrolment && !flow && err instanceof ApiError && [401,403].includes(err.status)
            ? 'Direct setup could not be authorized. Check your credentials or contact your identity operator for recovery.'
            : failure(err, Boolean(flow)));
      }
    } finally {
      if (active.current === controller) {
        active.current = null;
        setBusy(false);
      }
    }
  }
  if (registered) return <article className="sv-form"><h2>Authenticator registered</h2>
    <p role="status">Sign in with your password and new authenticator to open your workspace.</p>
    <Link className="sv-submit" to="/login">Sign in</Link></article>;
  return (
    <form ref={form} className="sv-form" onSubmit={submit} aria-labelledby="sv-form-title">
      <h2 id="sv-form-title" tabIndex={-1} ref={title}>
        {enrolment ? (flow ? 'Register your authenticator' : 'Account setup') : (flow ? 'Verify your identity' : 'Welcome back')}
      </h2>
      {!gateway && <p role="status" className="sv-notice">
        <strong>Preview only · Sign-in is off</strong>
        This HTTP page cannot connect to the authentication service. Ask your administrator for the secure HTTPS sign-in link.
      </p>}
      {gateway && !flow && (
        <p className="wave-instruction">
          {enrolment ? 'Existing Owners only. Enter your work email and current password. Independent approval is required before you add a passkey.' : 'Enter your work email and password. Next, confirm with your registered authenticator.'}
        </p>
      )}
      {flow ? (
        <p className="sv-help">
          {enrolment ? <>Give your identity operator this enrolment reference for independent approval within five minutes. <code>{flow}</code> Then register your authenticator.</> :
            'Use your registered authenticator. Your device may ask for a PIN or biometric verification.'}
        </p>
      ) : (
        <fieldset disabled={busy || !gateway}>
          <label htmlFor="sv-email">Email</label>
          <input
            id="sv-email"
            name="email"
            type="email"
            autoComplete="username"
            autoCapitalize="none"
            required
            placeholder="name@organisation.com"
          />
          <label htmlFor="sv-password">Password</label>
          <div className="sv-password">
            <input
              id="sv-password"
              name="password"
              aria-describedby={enrolment ? "password-guidance" : undefined}
              onInput={enrolment ? event => setLength(Array.from(event.currentTarget.value).length) : undefined}
              type={visible ? 'text' : 'password'}
              autoComplete="current-password"
              required
              placeholder="Enter your password"
            />
            <button
              type="button"
              onClick={() => setVisible(!visible)}
              aria-label={visible ? 'Hide password' : 'Show password'}
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
              >
                <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z" />
                <circle cx="12" cy="12" r="2.5" />
                {visible && <path d="m3 3 18 18" />}
              </svg>
            </button>
          </div>
          {enrolment && <p className="sv-help" id="password-guidance" aria-live="polite">
            {length === 0 ? 'Use your existing password of 12 to 128 characters.' :
              length < 12 ? 'Enter at least 12 characters.' :
              length > 128 ? 'Your password exceeds 128 characters.' : 'Password length meets the 12 to 128 character requirement.'}
          </p>}
        </fieldset>
      )}
      <button className="sv-submit" disabled={!gateway || busy}>
        {busy
          ? flow
            ? 'Verifying…'
            : 'Checking credentials…'
          : flow
            ? (enrolment ? 'Register authenticator' : 'Use authenticator')
            : 'Continue'}{' '}
        <span aria-hidden="true">→</span>
      </button>
      {flow && (
        <button type="button" className="sv-link" onClick={restart}>
          Restart sign-in
        </button>
      )}
      {gateway && <div role="status" className="sv-help">{busy ? 'Authentication in progress.' : ''}</div>}
      {error && (
        <p className="sv-error" role="alert">
          {error}
        </p>
      )}
      {enrolment && !flow && <Link className="sv-link" to="/invite">Choose another setup option</Link>}
      {enrolment && <Link className="sv-link" to="/login">Back to sign in</Link>}
      {!enrolment && !flow && (
        <div className="sv-entry">
          <span>First time here?</span> <Link className="sv-link" to="/invite">Account setup</Link>
          {gateway && <details>
            <summary>Having trouble signing in?</summary>
            <p>Use the email your administrator approved. For a forgotten password, lost authenticator or pending activation, contact your organisation administrator. Never share passwords or codes.</p>
          </details>}
        </div>
      )}
    </form>
  );
}
