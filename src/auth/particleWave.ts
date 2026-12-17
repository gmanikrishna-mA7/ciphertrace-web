import { WaveEngine } from './waves/WaveEngine';

export function mountWave(host: HTMLElement, onFailure: () => void) {
  const canvas = document.createElement('canvas');
  host.append(canvas);
  let engine: WaveEngine;
  try {
    engine = new WaveEngine(canvas, { onContextLost: onFailure });
  } catch (error) {
    canvas.remove();
    throw error;
  }
  const observer = new ResizeObserver(() => {
    engine.resize(host.clientWidth, host.clientHeight);
  });
  observer.observe(host);
  engine.start();
  return {
    pause: (paused: boolean) => engine.setPaused(paused),
    dispose() {
      observer.disconnect();
      engine.dispose();
      canvas.remove();
    },
  };
}
