import { useState } from 'react';
import type { WorkspaceRole } from './Shell';

const defaults = { accent: 'gold', compact: false, guidance: true, contrast: false };
type Options = typeof defaults;
const accents = ['gold', 'cyan', 'violet', 'mint'];

export function usePreferences(role: WorkspaceRole) {
  // Display choices only. Avoid storing any account, tenant or document identifiers.
  const key = 'ct.display.v1.' + role;
  const [options, setOptions] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) || '{}');
      return {
        accent: accents.includes(saved.accent) ? saved.accent as string : defaults.accent,
        compact: saved.compact === true, guidance: saved.guidance !== false, contrast: saved.contrast === true,
      };
    } catch { return defaults; }
  });
  const [notice, setNotice] = useState('');
  function update(changes: Partial<Options>) {
    const next = {...options, ...changes};
    setOptions(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
      setNotice('Saved on this browser.');
    } catch { setNotice('Browser storage unavailable. Applied to this screen only.'); }
  }
  return { options, controls: <>
    <fieldset><legend>Accent colour</legend>
      {accents.map(accent => <label key={accent} data-swatch={accent}>
        <input type="radio" name="accent" value={accent} checked={options.accent === accent}
          onChange={() => update({accent})}/>{accent[0].toUpperCase()+accent.slice(1)}
      </label>)}
    </fieldset>
    {([['compact', 'Compact lists'], ['contrast', 'Higher contrast'], ['guidance', 'Show workflow guide on overview']] as const)
      .map(([field, label]) => <label key={field}>{label}
        <input type="checkbox" checked={options[field]} onChange={e => update({[field]: e.target.checked})}/>
      </label>)}
    <p role="status">{notice}</p>
    <button onClick={() => update(defaults)}>Restore defaults</button>
  </> };
}
