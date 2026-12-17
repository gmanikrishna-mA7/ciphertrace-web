import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../../api/client';

export function message(error: unknown) {
  if (error instanceof ApiError) return error.message + (error.correlationId ? ' Reference ' + error.correlationId + '.' : '');
  return error instanceof Error && error.message ? error.message : 'The operation could not be completed.';
}

export function useAction() {
  const pending = useRef<AbortController | null>(null);
  const [state, setState] = useState({ busy: false, error: '' });
  useEffect(() => () => pending.current?.abort(), []);
  async function run(action: (signal: AbortSignal) => Promise<void>) {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setState({ busy: true, error: '' });
    try {
      await action(controller.signal);
      if (!controller.signal.aborted) setState({ busy: false, error: '' });
    } catch (error) {
      if (!controller.signal.aborted) setState({ busy: false, error: message(error) });
    } finally {
      if (pending.current === controller) pending.current = null;
    }
  }
  function clearError() {
    setState(current => current.error && !current.busy ? { ...current, error: '' } : current);
  }
  return { ...state, run, clearError };
}
