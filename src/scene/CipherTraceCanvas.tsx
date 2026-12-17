import { useEffect, useRef, useState } from 'react';
import type { ParticleEngine } from './ParticleEngine';

export function CipherTraceCanvas({
  chapter,
  progress,
  paused,
}: {
  chapter: number;
  progress: React.RefObject<number>;
  paused: boolean;
}) {
  const host = useRef<HTMLDivElement>(null),
    engine = useRef<ParticleEngine | null>(null),
    pause = useRef(paused);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let closed = false,
      shown = false;
    const sync = () => engine.current?.setView(progress.current, pause.current);
    import('./ParticleEngine')
      .then(({ ParticleEngine }) => {
        if (closed || !host.current) return;
        engine.current = new ParticleEngine(host.current, (value) => {
          if (value !== shown) {
            shown = value;
            setReady(value);
          }
        });
        sync();
      })
      .catch(() => setReady(false));
    window.addEventListener('ciphertrace-progress', sync);
    return () => {
      closed = true;
      window.removeEventListener('ciphertrace-progress', sync);
      engine.current?.dispose();
      engine.current = null;
    };
  }, [progress]);
  useEffect(() => {
    pause.current = paused;
    engine.current?.setView(progress.current, paused);
  }, [paused, progress]);
  return (
    <div className="sculpture" aria-hidden="true">
      <img
        className={ready ? 'plate concealed' : 'plate'}
        alt=""
        src={'/plates/' + chapter + '.webp'}
      />
      <div ref={host} className="gpu" />
    </div>
  );
}
