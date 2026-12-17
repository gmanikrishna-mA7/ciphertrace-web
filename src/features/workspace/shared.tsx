import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Shell } from './Shell';
import { ApiError } from '../../api/client';
import { page } from '../../api/workflows';
import './workflows.css';

import { message } from './action';
export { message, useAction } from './action';

export function Frame({ title, children }: { title: string; children?: ReactNode }) {
  return <Shell><header className="workspace-heading"><h1>{title}</h1></header>{children}</Shell>;
}

export function useRead<T>(
  read: (signal: AbortSignal) => Promise<T>, scope: string, poll: boolean | ((data: T) => boolean) = false,
) {
  const [value, setValue] = useState<{ scope: string; data?: T; error?: string }>();
  const [attempt, setAttempt] = useState(0);
  const reader = useRef(read);
  const pollPolicy = useRef(poll);
  const polling = Boolean(poll);
  useEffect(() => { reader.current = read; pollPolicy.current = poll; }, [read, poll]);
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let delay = 1000;
    async function fetchData() {
      let wait = delay;
      let repeat = polling;
      try {
        const data = await reader.current(controller.signal);
        const policy = pollPolicy.current;
        repeat = typeof policy === 'function' ? policy(data) : policy;
        if (!controller.signal.aborted) setValue({ scope, data });
      } catch (error) {
        if (!controller.signal.aborted) setValue({ scope, error: message(error) });
        if (error instanceof ApiError && error.status >= 400 && error.status < 500 &&
            ![408, 429].includes(error.status)) repeat = false;
        if (error instanceof ApiError && error.retryAfter) {
          const seconds = /^\d+$/.test(error.retryAfter) ? Number(error.retryAfter) * 1000
            : Date.parse(error.retryAfter) - Date.now();
          if (Number.isFinite(seconds)) wait = Math.max(wait, Math.min(seconds, 2_147_483_647));
        }
      } finally {
        if (repeat && !controller.signal.aborted) timer = setTimeout(fetchData, wait);
        delay = Math.min(delay * 2, 8000);
      }
    }
    // StrictMode can dispose the first effect before a request is needed.
    queueMicrotask(() => { if (!controller.signal.aborted) void fetchData(); });
    return () => { controller.abort(); clearTimeout(timer); };
  }, [scope, attempt, polling]);
  const current = value?.scope === scope ? value : undefined;
  return { ...current, loading: !current, refresh: () => setAttempt(n => n + 1) };
}

export function ReadState({ loading, error, refresh }: { loading: boolean; error?: string; refresh: () => void }) {
  return loading ? <p role="status">Loading…</p> : error ? <p role="alert">{error} <button onClick={refresh}>Try again</button></p> : null;
}

export function Paged<T>({ path, decode, render, empty, include, layout }: {
  layout?: (items: T[] | undefined, list: ReactNode) => ReactNode;
  path: string; decode: (value: unknown) => T; render: (item: T) => ReactNode; empty: string; include?: (item: T) => boolean;
}) {
  const [cursors, setCursors] = useState(['']);
  const cursor = cursors.at(-1) ?? '';
  const result = useRead(signal => page(path, cursor, decode, signal), path + '?' + cursor);
  const visible = result.data?.items.filter(item => !include || include(item)) ?? [];
  const list = <><ReadState {...result} />
    {result.error && cursors.length > 1 &&
      <button onClick={() => setCursors(previous => previous.slice(0, -1))}>Previous page</button>}
    {result.data && <>
      {visible.length ? <ul className="ct-records">{visible.map(render)}</ul> : <p>{empty}</p>}
      <div className="ct-actions">
        {cursors.length > 1 && <button onClick={() => setCursors(previous => previous.slice(0, -1))}>Previous page</button>}
        {result.data.next && <button onClick={() => { const next = result.data?.next; if (next) setCursors(previous => [...previous, next]); }}>Next page</button>}
        <button onClick={result.refresh}>Refresh</button>
      </div>
    </>}
  </>;
  return layout ? layout(result.data?.items, list) : list;
}

export function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
