import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { ReactNode } from 'react';
import type { mountWave } from './particleWave';
import './particleWave.css';

export function AuthLayout({ headline, description, children }: {
  headline: ReactNode;
  description: string;
  children: ReactNode;
}) {
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<ReturnType<typeof mountWave> | null>(null);
  const [paused, setPaused] = useState(false);
  const [ready, setReady] = useState(false);
  const [reduced, setReduced] = useState(
    () =>
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
  );
  useEffect(() => {
    const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    function change() {
      setReduced(Boolean(media?.matches));
    }
    media?.addEventListener('change', change);
    return () => media?.removeEventListener('change', change);
  }, []);
  useEffect(() => {
    if (reduced || !window.WebGL2RenderingContext || !window.ResizeObserver) {
      setReady(false);
      return;
    }
    let active = true;
    function failed() {
      if (active) {
        setReady(false);
        scene.current?.dispose();
        scene.current = null;
      }
    }
    import('./particleWave')
      .then(({ mountWave }) => {
        if (!active || !host.current) return;
        scene.current = mountWave(host.current, failed);
        setReady(true);
      })
      .catch(failed);
    return () => {
      active = false;
      scene.current?.dispose();
      scene.current = null;
    };
  }, [reduced]);
  useEffect(() => {
    scene.current?.pause(paused);
  }, [paused, ready, reduced]);
  const moving = ready && !reduced;
  return (
    <main className="wave-login">
      <div
        className={moving ? 'sv-art' : 'sv-art sv-still'}
        aria-hidden="true"
        ref={host}
      />
      <header className="sv-mast">
        <Link to="/" className="sv-brand">
          <svg
            viewBox="0 0 40 40"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            aria-hidden="true"
          >
            {[1, 0.694, 0.388].map((scale) => (
              <polygon
                key={scale}
                transform={`translate(20 20) scale(${scale})`}
                points="13.86,-8 0,-16 -13.86,-8 -13.86,8 0,16 13.86,8"
              />
            ))}
          </svg>{' '}
          <span>
            CipherTrace<small>Protocol · Security</small>
          </span>
        </Link>
        <Link className="sv-home" to="/">
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            width="21"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
          >
            <path d="m2 11 10-9 10 9m-3-2v12h-5v-7h-4v7H5V9" />
          </svg>{' '}
          Back to home
        </Link>
      </header>
      <div className="sv-content">
        <div className="wave-intro">
          <h1>{headline}</h1>
          <p>{description}</p>
        </div>
        {children}
      </div>
      <div className="wave-controls">
        {moving && (
          <button
            className="sv-motion"
            aria-pressed={paused}
            onClick={() => setPaused(!paused)}
          >
            <span aria-hidden="true">{paused ? '▷' : 'Ⅱ'}</span>{' '}
            {paused ? 'Resume motion' : 'Pause motion'}
          </button>
        )}
      </div>
    </main>
  );
}
