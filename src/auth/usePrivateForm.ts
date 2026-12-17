import { useEffect, useRef } from 'react';

// Keep retryable input in the form only. Clear even when the browser caches the page.
export function usePrivateForm() {
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const node = form.current;
    let timer: number | undefined;
    function clear() {
      window.clearTimeout(timer);
      node?.querySelectorAll<HTMLInputElement>('input[name=password], input[name=repeat], input[name=code]')
        .forEach(input => { input.value = ''; });
    }
    function arm() {
      window.clearTimeout(timer);
      timer = window.setTimeout(clear, 120_000);
    }
    node?.addEventListener('input', arm);
    node?.addEventListener('submit', arm);
    window.addEventListener('pagehide', clear);
    return () => {
      clear();
      node?.removeEventListener('input', arm);
      node?.removeEventListener('submit', arm);
      window.removeEventListener('pagehide', clear);
    };
  }, []);
  return form;
}
