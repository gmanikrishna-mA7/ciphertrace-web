import { PrivacyShield } from './PrivacyShield';
import { useEffect, useRef, useState } from 'react';
import { protectedContent } from '../../crypto/delivery-proof';
import { useActiveMembership } from '../../app/SessionBoundary';
import { sessionRequest } from '../../auth/liveLogin';
import { message } from '../workspace/shared';
import { createPageViewer } from './content';

const windows = [
  { value: 'shield', label: 'Adjustable privacy strip' },
  { value: 'full', label: 'Full page' },
  { value: 'reading', label: 'Reading window' },
  { value: 'narrow', label: 'Narrow reading window' },
] as const;

type WindowSize = typeof windows[number]['value'];

export function ProtectedPages({ id, count, expires, proof, narrowByDefault }: {
  id: string; count: number; expires: number; proof: boolean; narrowByDefault: boolean;
}) {
  const { userId, id: membership, organization_id } = useActiveMembership();
  const [page, select] = useState(1);
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [zoomed, setZoomed] = useState(false);
  const [size, setSize] = useState<WindowSize>(narrowByDefault ? 'reading' : 'shield');
  const [mask, setMask] = useState(true);
  const [focused, setFocused] = useState(() => !document.hidden && document.hasFocus());
  const [fullscreen, setFullscreen] = useState(false);
  const [fullscreenError, setFullscreenError] = useState('');
  const panel = useRef<HTMLElement>(null);
  const viewport = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (Date.now() >= expires * 1000) return;
    let live = true;
    const viewer = createPageViewer(sessionRequest, 20 * 1024 ** 2, setUrl, proof ? signal =>
      protectedContent({ id: membership, organization_id, userId }, id, page, signal) : undefined);
    setError('');
    // A synchronous effect cleanup can invalidate this load before it reaches the network.
    queueMicrotask(() => {
      if (!live || Date.now() >= expires * 1000) return;
      void viewer.load(id, page, true).catch(error => { if (live) setError(message(error)); });
    });
    return () => { live = false; viewer.clear(); };
  }, [id, page, expires, attempt, proof, membership, userId, organization_id]);

  useEffect(() => {
    const checkFocus = () => setFocused(!document.hidden && document.hasFocus());
    const blur = () => setFocused(false);
    const updateFullscreen = () => setFullscreen(document.fullscreenElement === panel.current);
    window.addEventListener('blur', blur);
    window.addEventListener('focus', checkFocus);
    document.addEventListener('visibilitychange', checkFocus);
    document.addEventListener('fullscreenchange', updateFullscreen);
    return () => {
      window.removeEventListener('blur', blur);
      window.removeEventListener('focus', checkFocus);
      document.removeEventListener('visibilitychange', checkFocus);
      document.removeEventListener('fullscreenchange', updateFullscreen);
    };
  }, []);

  function move(next: number) {
    setUrl(null);
    setError('');
    viewport.current?.scrollTo?.(0, 0);
    select(next);
  }

  async function toggleFullscreen() {
    try {
      setFullscreenError('');
      if (document.fullscreenElement === panel.current) await document.exitFullscreen();
      else await panel.current?.requestFullscreen();
    } catch {
      setFullscreenError('Fullscreen is unavailable in this browser.');
    }
  }

  return <section ref={panel} className="ct-protected-pages" aria-label="Protected document pages">
    <div className="ct-actions">
      <button disabled={page <= 1} onClick={() => move(page - 1)}>Previous page</button>
      <span>Page {page} of {count}</span>
      <button disabled={page >= count} onClick={() => move(page + 1)}>Next page</button>
      <button aria-pressed={zoomed} onClick={() => setZoomed(!zoomed)}>{zoomed ? 'Fit to screen' : 'Show actual size'}</button>
      {document.fullscreenEnabled && <button onClick={() => void toggleFullscreen()}>
        {fullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
      </button>}
    </div>
    <fieldset><legend>Privacy Shield</legend>
      <label>Reading mode<select value={size} onChange={event => {
        const option = windows.find(item => item.value === event.target.value);
        if (option) setSize(option.value);
      }}>{windows.map(item => <option value={item.value} key={item.value}>{item.label}</option>)}</select></label>
      <label><input type="checkbox" checked={mask} onChange={event => setMask(event.target.checked)} />
        Mask the page when this window loses focus</label>
      <p id="ct-privacy-help">Use the arrow keys or scroll inside the reading window to move through the page. Masking reduces exposure and cannot prevent capture.</p>
    </fieldset>
    {fullscreenError && <p role="alert">{fullscreenError}</p>}
    {error ? <p role="alert">{error} <button onClick={() => setAttempt(n => n + 1)}>Try again</button></p>
      : !url ? <p role="status">{proof ? 'Verifying your browser key and page integrity…' : 'Loading protected page…'}</p>
        : <div ref={viewport} role="region" aria-label="Document reading window" aria-describedby="ct-privacy-help"
          tabIndex={size === 'full' && !zoomed ? undefined : 0} className="ct-page-window"
          data-window-size={size} data-actual-size={zoomed}>
          {mask && !focused ? <p role="status">Page masked while the window is out of focus.</p>
            : size === 'shield' ? <PrivacyShield><img src={url} alt={'Marked document, page ' + page} /></PrivacyShield>
            : <img src={url} alt={'Marked document, page ' + page} />}
        </div>}
  </section>;
}
