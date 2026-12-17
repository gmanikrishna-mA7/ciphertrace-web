import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError, createApiClient } from '../api/client';
import { invalid, record, string, uuid } from '../api/workflows';
import { b64url, canonical, checkedChallenge, encoded32, signChecked } from '../crypto/workflow-signing';
import { generateDeviceKey, exportPublicKey } from '../crypto/device-key';
import { storeDeviceKey } from '../crypto/device-store';
import { useAction } from '../features/workspace/action';
import { AuthLayout } from './AuthLayout';
import { checkBrowserSupport } from './browser-support';
import { createCredential } from './webauthn';

const steps = [
  ['Verify invitation', 'Use the identity operator’s code. Have your separate redemption code ready. Keep this tab open during setup.', 'Verify identity code'],
  ['Redeem invitation', 'Enter the separate code from the approving authority. Your setup session lasts up to 15 minutes.', 'Redeem code'],
  ['Secure your account', 'Choose a password. Then follow the device prompt to register your authenticator.', 'Register authenticator'],
  ['Set up signing', 'Create a separate signing key in this browser profile. Keep this profile and its site data for future signed requests.', 'Create signing key'],
  ['Awaiting activation', 'Setup is recorded. A separate authority must confirm membership and your signing key before you can sign in.', 'Check activation'],
  ['Account activated', 'Sign in with your password and registered authenticator.', 'Sign in'],
];

function accountId(encoded: string) {
  const bytes = atob(encoded.replaceAll('-', '+').replaceAll('_', '/'));
  if (bytes.length !== 16) invalid();
  const hex = Array.from(bytes, c => c.charCodeAt(0).toString(16).padStart(2,'0')).join('');
  return string([hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-'), uuid);
}

export function InvitationSetup() {
  const heading = useRef<HTMLHeadingElement>(null);
  const [step, setStep] = useState(0);
  const [feedback,setFeedback] = useState('');
  const csrf = useRef('');
  const account = useRef('');
  const action = useAction();
  const [title,help,button] = steps[step];
  const secure = location.protocol === 'https:' && window.isSecureContext;
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = true; };
    if (step > 0) heading.current?.focus();
    if (step > 0 && step < 4) window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [step]);

  async function advance(data: FormData, signal: AbortSignal) {
    checkBrowserSupport(location.origin);
    // Do not use the ordinary membership session or persist the ceremony CSRF token.
    async function send(path: string, body?: object) {
      const headers = new Headers();
      if (path !== 'session') headers.set('X-CSRF-Token',string(csrf.current,encoded32));
      if (body) headers.set('Content-Type','application/json');
      const response = await createApiClient(() => headers)('/onboarding/' + path, {
        method: body ? 'POST' : 'GET', signal, headers, body: body ? canonical(body) : undefined,
      });
      const result = record(await response.json());
      signal.throwIfAborted();
      return result;
    }
    if (step === 0) {
      const res = await send('session',{invitation_id:string(data.get('invitation'),uuid),
        ceremony_credential:string(data.get('code'),encoded32)});
      if (res.status !== 'IDENTITY_VERIFIED') invalid();
      csrf.current = string(res.csrf_token,encoded32);
    } else if (step === 1) {
      const res = await send('redeem',{redemption_credential:string(data.get('code'),encoded32)});
      if (res.status !== 'REDEEMED') invalid();
    } else if (step === 2) {
      const password = string(data.get('password'));
      if (password !== data.get('repeat')) throw new Error('Passwords differ. Enter the same password twice.');
      const options = record((await send('webauthn/options',{password})).publicKey);
      const user = accountId(string(record(options.user).id,/^[\w-]{22}$/));
      const credential = await createCredential(options as unknown as PublicKeyCredentialCreationOptionsJSON,
        location.origin, location.hostname, signal);
      if ((await send('webauthn/verify',{credential})).status !== 'MFA_ENROLLED') invalid();
      account.current = user;
    } else if (step === 3) {
      const pair = await generateDeviceKey();
      const public_key = b64url(await exportPublicKey(pair.publicKey));
      const raw = record((await send('key/challenge',{public_key})).payload);
      const keyId = string(raw.key_id,uuid);
      const checked = checkedChallenge(raw,{purpose:'key-enrolment-v1',subject_user_id:string(account.current,uuid),
        public_key,key_id:keyId},['expires_at']);
      const envelope = await signChecked(checked,pair.privateKey);
      signal.throwIfAborted();
      await storeDeviceKey({userId:account.current,keyId,deploymentId:string(raw.deployment_id,uuid)},pair);
      if ((await send('key/verify',envelope)).status !== 'ENROLLED_PENDING_ACTIVATION') invalid();
    } else if (step === 4) {
      const res = await send('status');
      if (res.status === 'ENROLLED') {
        setFeedback('Still pending. Your operator can confirm activation after the session ends.');
        return;
      }
      if (res.status !== 'ACTIVATED') invalid();
      csrf.current = '';
    }
    setStep(step + 1);
  }

  return <AuthLayout headline={<>Join your<br/><em>organisation.</em></>} description="Complete setup with the codes issued by your organisation.">
    <form className="sv-form" autoComplete="off" onSubmit={e=>{
      e.preventDefault();
      if (!secure || step === 5 || action.busy) return;
      const data = new FormData(e.currentTarget);
      // Keep the invitation ID on retry, but never retain codes or passwords.
      for (const field of e.currentTarget.querySelectorAll<HTMLInputElement>('input[type=password]')) field.value = '';
      setFeedback('');
      void action.run(async signal=>{
        try { await advance(data,signal); }
        catch (error) {
          if (error instanceof ApiError) {
            if ([401,403,404,410].includes(error.status)) throw new Error('Setup is unavailable or expired. Contact the identity operator before retrying.');
            throw error;
          }
          if (error instanceof DOMException && error.name==='NotAllowedError') throw new Error('Authenticator setup was cancelled or timed out. Try again.');
          if (data.has('password') && data.get('password') !== data.get('repeat')) throw new Error('Passwords differ. Enter the same password twice.');
          throw new Error('Setup could not be confirmed. Check your browser support and contact the operator before restarting.');
        }
      });
    }}>
      <p className="sv-help" role="status">{step<5 ? 'Step '+(step+1)+' of 5' : 'Setup complete'}</p>
      <h2 ref={heading} tabIndex={-1}>{title}</h2><p className="wave-instruction">{help}</p>
      {!secure ? <p role="alert" className="sv-error">Open the configured HTTPS site to continue.</p> :
        step===5 ? <Link to="/login" className="sv-submit">Sign in</Link> : <>
          <fieldset key={step} disabled={action.busy}>
            {step===0 && <><label htmlFor="invite">Invitation ID</label><input id="invite" name="invitation" required pattern={uuid.source.slice(1,-1)} /></>}
            {step<2 && <><label htmlFor="code">{step===0?'Identity code':'Redemption code'}</label>
              <input type="password" id="code" autoComplete="off" name="code" required minLength={43} maxLength={43}/></>}
            {step===2 && <><label htmlFor="password">New password (12–128 characters)</label>
              <input id="password" name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={128}/>
              <label htmlFor="repeat">Confirm password</label>
              <input id="repeat" name="repeat" type="password" autoComplete="new-password" required minLength={12} maxLength={128}/></>}
          </fieldset>
          <button className="sv-submit" disabled={action.busy}>{action.busy?'Checking…':button}</button>
        </>}
      {action.error && <p role="alert" className="sv-error">{action.error}</p>}
      {feedback && <p role="status" className="sv-help">{feedback}</p>}
      {(step===0 || step===4) && <Link className="sv-link" to="/login">Back to sign in</Link>}
    </form>
  </AuthLayout>;
}
