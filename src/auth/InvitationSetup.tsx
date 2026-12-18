import { usePrivateForm } from './usePrivateForm';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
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
  ['Verify invitation', 'Wait for both codes. Enter the identity operator’s code first. Keep this tab open. For missing or expired codes, ask your administrator to check the invitation ID.', 'Verify identity code'],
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

export function InvitationSetup({administrator=false}:{administrator?:boolean}) {
  const form = usePrivateForm();
  const prefill = useLocation().hash.slice(1);
  const heading = useRef<HTMLHeadingElement>(null);
  const [step, setStep] = useState(0);
  const [feedback,setFeedback] = useState('');
  const csrf = useRef('');
  const account = useRef('');
  const uncertain = useRef(false);
  const action = useAction();
  const [title,help,button] = administrator && step===0
    ? ['Administrator activation','Enter the Activation ID from your operator or open their link to fill it in. Enter the separate 43-character activation code. Complete setup before the expiry your operator gave you, within 30 minutes. Keep this tab open.','Verify activation code']
    : steps[step];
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
      const response = await createApiClient(() => headers)((administrator ? '/first-admin/' : '/onboarding/') + path, {
        method: body ? 'POST' : 'GET', signal, headers, body: body ? canonical(body) : undefined,
      });
      const result = record(await response.json());
      signal.throwIfAborted();
      return result;
    }
    // Resolve a lost response using the cookie and in-memory ceremony CSRF.
    async function confirm(path: string, body: object, expected: string, committed: string) {
      try {
        if ((await send(path, body)).status !== expected) invalid();
      } catch (error) {
        if (!(error instanceof TypeError || error instanceof SyntaxError ||
              (error instanceof ApiError && error.status >= 500))) throw error;
        uncertain.current = true;
        const status = await send('status');
        uncertain.current = false;
        if (status.status !== committed || (path === 'webauthn/verify' && status.mfa_enrolled !== true)) throw error;
      }
    }
    if (uncertain.current) {
      const status = await send('status');
      uncertain.current = false;
      if ((step === 1 && status.status === 'REDEEMED') ||
          (step === 2 && status.status === 'REDEEMED' && status.mfa_enrolled === true) ||
          (step === 3 && status.status === 'ENROLLED')) {
        setStep(step + 1);
        return;
      }
    }
    if (step === 0) {
      const res = await send('session',{invitation_id:string(data.get('invitation'),uuid),
        ceremony_credential:string(data.get('code'),encoded32)});
      if (res.status !== (administrator ? 'REDEEMED' : 'IDENTITY_VERIFIED')) invalid();
      csrf.current = string(res.csrf_token,encoded32);
    } else if (step === 1) {
      await confirm('redeem',{redemption_credential:string(data.get('code'),encoded32)},'REDEEMED','REDEEMED');
    } else if (step === 2) {
      const password = string(data.get('password'));
      const options = record((await send('webauthn/options',{password})).publicKey);
      const user = accountId(string(record(options.user).id,/^[\w-]{22}$/));
      const credential = await createCredential(options as unknown as PublicKeyCredentialCreationOptionsJSON,
        location.origin, location.hostname, signal);
      account.current = user;
      await confirm('webauthn/verify',{credential},'MFA_ENROLLED','REDEEMED');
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
      await confirm('key/verify',envelope,'ENROLLED_PENDING_ACTIVATION','ENROLLED');
    } else if (step === 4) {
      const res = await send('status');
      if (res.status === 'ENROLLED') {
        setFeedback('Still pending. Your operator can confirm activation after the session ends.');
        return;
      }
      if (res.status !== 'ACTIVATED') invalid();
      csrf.current = '';
    }
    form.current?.querySelectorAll<HTMLInputElement>('input[type=password]').forEach(input => { input.value = ''; });
    setStep(administrator && step===0 ? 2 : step + 1);
  }

  return <AuthLayout headline={administrator ? <>Activate your<br/><em>account.</em></> : <>Join your<br/><em>organisation.</em></>} description={administrator ? "Only for an independently approved first Administrator." : "Complete setup with the codes issued by your organisation."}>
    <form ref={form} className="sv-form" autoComplete="off" onSubmit={e=>{
      e.preventDefault();
      if (!secure || step === 5 || action.busy) return;
      const data = new FormData(e.currentTarget);
      const code = e.currentTarget.querySelector<HTMLInputElement>('input[name=code]');
      if (code) code.value = '';
      setFeedback('');
      void action.run(async signal=>{
        if (step < 2 && !encoded32.test(String(data.get('code'))))
          throw new Error('Enter the complete 43-character code exactly as issued.');
        if (step === 2) {
          const length = Array.from(String(data.get('password'))).length;
          if (length < 12 || length > 128) throw new Error('Use 12 to 128 characters for your password.');
          if (data.get('password') !== data.get('repeat')) throw new Error('Passwords differ. Enter the same password twice.');
        }
        try { await advance(data,signal); }
        catch (error) {
          if (error instanceof ApiError) {
            if (error.status === 404 || error.status >= 500)
              throw new Error('Setup service unavailable. Keep this tab open and contact your operator if this continues.');
            if ([401,403,410].includes(error.status)) {
              if (step === 0 && administrator) throw new Error('Activation declined. Check the code and ask your operator about expiry or prior use. After five failures wait five minutes.');
              if (step === 0) throw new Error('Check the invitation ID and identity code. After five failures wait five minutes. Ask your administrator to confirm approval, expiry and prior use.');
              if (step === 1 && error.status === 403) throw new Error('Redemption declined. Check the separate approval code. After five failed attempts wait five minutes.');
              form.current?.querySelectorAll<HTMLInputElement>('input[type=password]').forEach(input => { input.value = ''; });
              throw new Error('Setup session or approval could not be verified. Ask the operator to check expiry and activation before requesting a replacement.');
            }
            throw error;
          }
          if (error instanceof DOMException && error.name==='NotAllowedError') throw new Error('Authenticator setup was cancelled or timed out. Try again.');
          if (error instanceof TypeError) throw new Error('Connection interrupted. Keep this tab open and retry. If a code was consumed, ask your operator to check its status.');
          if (error instanceof Error && error.message === 'Unexpected WebAuthn relying party')
            throw new Error('The authenticator configuration does not match this site. Contact your operator.');
          throw new Error('Setup could not be confirmed. Check your browser support and contact the operator before restarting.');
        }
      });
    }}>
      <p className="sv-help" role="status">{step<5 ? administrator ? 'Step '+(step || 1)+' of 4' : 'Step '+(step+1)+' of 5' : 'Setup complete'}</p>
      <h2 ref={heading} tabIndex={-1}>{title}</h2><p className="wave-instruction">{help}</p>
      {!secure ? <p role="alert" className="sv-error">Open the configured HTTPS site to continue.</p> :
        step===5 ? <Link to="/login" className="sv-submit">Sign in</Link> : <>
          <fieldset key={step === 0 ? prefill : step} disabled={action.busy}>
            {step===0 && <><label htmlFor="invite">{administrator?'Activation ID':'Invitation ID'}</label><input id="invite" name="invitation" defaultValue={uuid.test(prefill) ? prefill : ''} required pattern={uuid.source.slice(1,-1)} /></>}
            {step<2 && <><label htmlFor="code">{administrator?'Activation code':step===0?'Identity code':'Redemption code'}</label>
              <input type="password" id="code" autoComplete="off" name="code" required/></>}
            {step===2 && <><label htmlFor="password">New password</label>
              <input id="password" name="password" type="password" autoComplete="new-password" aria-describedby="password-policy" required/>
              <p className="sv-help" id="password-policy">Use 12 to 128 characters.</p>
              <label htmlFor="repeat">Confirm password</label>
              <input id="repeat" name="repeat" type="password" autoComplete="new-password" required/></>}
          </fieldset>
          <button className="sv-submit" disabled={action.busy}>{action.busy?'Checking…':button}</button>
        </>}
      {action.error && <p role="alert" className="sv-error">{action.error}</p>}
      {feedback && <p role="status" className="sv-help">{feedback}</p>}
      {(step===0 || step===4) && <Link className="sv-link" to="/login">Back to sign in</Link>}
    </form>
  </AuthLayout>;
}
