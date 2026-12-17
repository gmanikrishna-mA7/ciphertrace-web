import { useEffect, useRef, useState } from 'react';
import { CipherTraceCanvas } from '../../scene/CipherTraceCanvas';
import { frameAt, projectLandmark } from '../../scene/framing';
import { shots, chapters, shotAction, captionAt } from './chapters';

const navigation = [
  ['Manifesto', 'manifesto'],
  ['After access', 'document'],
  ['Architecture', 'authorities'],
  ['Verification', 'forensics'],
];
function Mark() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 40 40"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinejoin="round"
    >
      {[16, 11.1, 6.2].map((r) => (
        <path
          key={r}
          d={Array.from({ length: 6 }, (_, i) => {
            const a = ((i + 0.5) * Math.PI) / 3;
            return (
              (i ? 'L' : 'M') +
              (20 + r * Math.cos(a)) +
              ' ' +
              (20 - r * Math.sin(a))
            );
          }).join(' ')}
        />
      ))}
    </svg>
  );
}
function Icon({
  name,
}: {
  name:
    | 'next'
    | 'prev'
    | 'down'
    | 'motion'
    | 'play'
    | 'menu'
    | 'close'
    | 'layers';
}) {
  const paths = {
    next: 'M7 4l8 8-8 8',
    prev: 'M16 4l-8 8 8 8',
    down: 'M12 3v17m-6-6 6 6 6-6',
    motion: 'M9 5v14m6-14v14',
    play: 'm8 5 10 7-10 7z',
    menu: 'M3 8h18M3 16h18',
    close: 'm5 5 14 14M19 5 5 19',
    layers: 'm3 9 9-5 9 5-9 5zM3 14l9 5 9-5',
  };
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
const two = (n: number) => String(n).padStart(2, '0');
const gateNotes: Record<number, string[]> = {
  4: [
    'Ed25519 signature',
    'Fresh nonce',
    'Access policy',
    'Ledger confirmation',
  ],
  5: ['Visible session mark', 'Metadata token'],
  6: ['Receipt hash', 'Output hash', 'Fingerprint commitment'],
  8: [
    'Content comparison',
    'Historical signatures',
    'Ledger evidence',
    'Session association',
  ],
};
export function ManifestoPage() {
  const [active, setActive] = useState(0),
    [menu, setMenu] = useState(false);
  const [caption, setCaption] = useState(shots[0].specimen);
  const [paused, setPaused] = useState(
    () => matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  const progress = useRef(0),
    toggle = useRef<HTMLButtonElement>(null),
    readout = useRef<HTMLDivElement>(null),
    root = useRef<HTMLDivElement>(null),
    still = useRef(paused);
  still.current = paused;
  useEffect(() => {
    const sections = [...document.querySelectorAll<HTMLElement>('[data-shot]')];
    let offsets: number[] = [],
      frame = 0;
    function update() {
      frame = 0;
      const y = window.scrollY;
      let i = offsets.findIndex((top) => top > y) - 1;
      if (i === -2) i = offsets.length - 1;
      i = Math.max(0, i);
      progress.current = Math.max(
        0,
        Math.min(
          9,
          i +
            (i < 9
              ? (y - offsets[i]) / Math.max(1, offsets[i + 1] - offsets[i])
              : 0),
        ),
      );
      const shot = Math.round(progress.current);
      const position = still.current ? shot : progress.current;
      root.current?.style.setProperty('--plot-x', frameAt(position, 0) + 'vw');
      setCaption(captionAt(position, shot));
      setActive(shot);
      readout.current?.style.setProperty(
        '--progress',
        String(progress.current / 9),
      );
      window.dispatchEvent(new Event('ciphertrace-progress'));
    }
    const resize = () => {
      offsets = sections.map(
        (el) => el.getBoundingClientRect().top + window.scrollY,
      );
      update();
    };
    const scroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(document.body);
    resize();
    window.addEventListener('scroll', scroll, { passive: true });
    window.addEventListener('resize', resize);
    const pref = matchMedia('(prefers-reduced-motion: reduce)');
    const changed = () => setPaused(pref.matches);
    pref.addEventListener('change', changed);
    const hash = document.getElementById(location.hash.slice(1));
    if (hash) hash.scrollIntoView({ behavior: 'instant' });
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', scroll);
      window.removeEventListener('resize', resize);
      pref.removeEventListener('change', changed);
    };
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle('still', paused);
    return () => document.documentElement.classList.remove('still');
  }, [paused]);
  useEffect(() => {
    if (!menu) return;
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenu(false);
        toggle.current?.focus();
      }
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [menu]);
  useEffect(() => {
    const section = document
      .getElementById(shots[active].id)
      ?.closest('section');
    const copy = section?.querySelector<HTMLElement>('.copy');
    if (!copy) return;
    const measure = () =>
      document.documentElement.style.setProperty(
        '--copy-bottom',
        copy.offsetTop + copy.offsetHeight + 'px',
      );
    const observer = new ResizeObserver(measure);
    observer.observe(copy);
    measure();
    return () => observer.disconnect();
  }, [active]);
  const group = active >= 7 ? 3 : active >= 3 ? 2 : active > 0 ? 1 : 0;
  const chapter = chapters.findIndex((c) => c.shots.includes(active));
  return (
    <div ref={root} className="exhibit" data-view={active}>
      <a href="#manifesto" className="skip">
        Skip to manifesto
      </a>
      <header className="mast">
        <a className="wordmark" href="#manifesto" aria-label="CipherTrace home">
          <Mark />
          CipherTrace
        </a>
        <nav
          id="chapternav"
          className={menu ? 'nav open' : 'nav'}
          aria-label="Main navigation"
        >
          {navigation.map(([label, id], i) => (
            <a
              key={id}
              aria-current={i === group ? 'location' : undefined}
              onClick={() => setMenu(false)}
              href={'#' + id}
            >
              {label}
            </a>
          ))}
        </nav>
        <a className="header-action" href="/login">
          Get started <span aria-hidden="true">↗</span>
        </a>
        <button
          ref={toggle}
          className="menu-toggle"
          aria-label={menu ? 'Close navigation' : 'Open navigation'}
          aria-expanded={menu}
          aria-controls="chapternav"
          onClick={() => setMenu(!menu)}
        >
          <Icon name={menu ? 'close' : 'menu'} />
        </button>
      </header>
      <div className="observatory">
        <div className="field" />
        <div className="plot">
          <CipherTraceCanvas
            chapter={active}
            progress={progress}
            paused={paused}
          />
          {active === 3 && (
            <div className="field-labels" aria-hidden="true">
              {[
                [-0.86, 0.44, 0.05],
                [0.88, 0.32, -0.12],
                [0.18, -0.85, -0.16],
              ].map((point, i) => {
                const [x, y] = projectLandmark(3, point);
                return (
                  <span
                    key={i}
                    className={'field-label label-' + i}
                    style={{
                      left: `calc(50% + ${x}cqh)`,
                      top: `calc(50% + ${y}cqh)`,
                    }}
                  >
                    Authority 0{i + 1}
                  </span>
                );
              })}
            </div>
          )}
          <div className="specimen">
            <span className="tag">
              {active === 0 ? 'Sculpture study' : 'Illustrated sequence'}
            </span>
            <i />
            {caption}
          </div>
        </div>
      </div>
      <main>
        {chapters.map((part, index) => {
          const first = part.shots[0];
          const i = Math.min(
            part.shots[part.shots.length - 1],
            Math.max(first, active),
          );
          const c = shots[i],
            H = index === 0 ? 'h1' : 'h2';
          return (
            <section
              key={first}
              className={'chapter composition-' + index}
              aria-labelledby={'title-' + index}
              style={{
                height:
                  'calc(100svh + ' +
                  ((part.shots.length - 1) * 65 + (index === 3 ? 48 : 0)) +
                  'svh)',
              }}
            >
              {part.shots.map((shot, k) => (
                <div
                  className="shot-anchor"
                  data-shot={shot}
                  id={shots[shot].id}
                  key={shot}
                  tabIndex={-1}
                  aria-label={shots[shot].name}
                  style={{ top: k * 65 + 'svh' }}
                />
              ))}
              <div className="chapter-frame">
                <div className={'copy' + (index === 0 ? ' opening' : '')}>
                  <div className="eyebrow">
                    <i />
                    {index === 0
                      ? c.tag
                      : index === 3
                        ? 'Illustrated protocol'
                        : part.name}
                  </div>
                  <H id={'title-' + index}>
                    {c.title} <em>{c.accent}</em>
                  </H>
                  <p>{c.body}</p>
                  {index === 0 || index === 5 ? (
                    <div className="actions">
                      <a
                        className="primary"
                        href={index === 0 ? '#document' : '#authorities'}
                      >
                        {index === 0
                          ? 'Enter the manifesto'
                          : 'Explore the architecture'}{' '}
                        <Icon name="down" />
                      </a>
                      <a
                        className="text-action"
                        href={index === 0 ? '#authorities' : '#manifesto'}
                      >
                        {index === 0 ? 'View architecture' : 'Replay'}{' '}
                        <span aria-hidden="true">↗</span>
                      </a>
                    </div>
                  ) : (
                    <div className="annotations">
                      <span>{c.note}</span>
                      {gateNotes[i]?.map((t) => <small key={t}>{t}</small>)}
                    </div>
                  )}
                  {part.shots.length > 1 && (
                    <nav
                      className="shot-links"
                      aria-label={part.name + ' sequence'}
                    >
                      {part.shots.map((n) => (
                        <a
                          key={n}
                          aria-current={i === n ? 'step' : undefined}
                          href={'#' + shots[n].id}
                        >
                          {shotAction[n]}
                        </a>
                      ))}
                    </nav>
                  )}
                </div>
              </div>
            </section>
          );
        })}
      </main>
      <footer className="reader" ref={readout}>
        <div className="reading">
          <span className="tag">CHAPTER</span>
          <b>{two(chapter + 1)}</b>
          <span className="of">/ 06</span>
          <i />
          <span className="current">{chapters[chapter].name}</span>
        </div>
        <nav className="ticks" aria-label="Chapter index">
          {chapters.map((c, i) => (
            <a
              href={'#' + shots[c.shots[0]].id}
              key={c.name}
              title={c.name}
              aria-label={'Chapter ' + (i + 1) + ', ' + c.name}
              aria-current={i === chapter ? 'step' : undefined}
              className={i <= chapter ? 'filled' : ''}
            >
              <i />
            </a>
          ))}
        </nav>
        <div className="transport">
          <button
            title={paused ? 'Resume motion' : 'Pause motion'}
            aria-label={paused ? 'Resume motion' : 'Pause motion'}
            aria-pressed={paused}
            onClick={() => setPaused(!paused)}
          >
            <Icon name={paused ? 'play' : 'motion'} />
          </button>
          <a
            href={'#' + shots[active === 9 ? 0 : active + 1].id}
            aria-label={active === 9 ? 'Return to opening' : 'Next step'}
          >
            <Icon name="next" />
          </a>
        </div>
      </footer>
    </div>
  );
}
