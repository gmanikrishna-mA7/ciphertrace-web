import { useEffect, useState } from 'react';
import { ApiError } from '../../api/client';
import { get, post } from '../../api/workflows';
import { useAction, useRead } from './shared';

export type WatermarkOptions = {
  visible: boolean;
  invisible: boolean;
  metadata: boolean;
};

export const defaultWatermarks = (classification: number): WatermarkOptions =>
  classification >= 2
    ? { visible: true, invisible: true, metadata: true }
    : { visible: true, invisible: false, metadata: true };

export function formatWatermarks(opts: WatermarkOptions): string {
  const parts: string[] = [];
  if (opts.visible) parts.push('Visible');
  if (opts.invisible) parts.push('Invisible');
  if (opts.metadata) parts.push('Metadata');
  return parts.length ? parts.join(' + ') : 'None';
}

const layers = [
  {
    key: 'visible' as const,
    title: 'Visible PDF mark',
    detail: '3 per-page margin CT1 tokens + classification label on downloads',
  },
  {
    key: 'invisible' as const,
    title: 'Invisible watermark',
    detail: 'Stealth PDF stream (render_mode=3) & ML RF-VIEW PNG mark',
  },
  {
    key: 'metadata' as const,
    title: 'Metadata mark (XMP)',
    detail: 'Embeds session token in urn:ciphertrace:fingerprint:1 metadata',
  },
];

export function WatermarkSelector({
  classificationLabel,
  value,
  onChange,
  disabled = false,
}: {
  classificationLabel: string;
  value: WatermarkOptions;
  onChange: (next: WatermarkOptions) => void;
  disabled?: boolean;
}) {
  const [warning, setWarning] = useState('');
  const allOn = value.visible && value.invisible && value.metadata;

  function toggle(key: keyof WatermarkOptions) {
    const next = { ...value, [key]: !value[key] };
    if (!next.visible && !next.invisible && !next.metadata) {
      setWarning('At least one forensic watermark layer must remain active.');
      return;
    }
    setWarning('');
    onChange(next);
  }

  function applyPreset(next: WatermarkOptions) {
    setWarning('');
    onChange(next);
  }

  return <section className="ct-wm-box" aria-label="Watermark and document protection">
    <div className="ct-wm-head">
      <div>
        <strong>Document protection &amp; watermarks ({classificationLabel})</strong>
        <small>Active profile: {formatWatermarks(value)} + Besu Two-Gate Ledger</small>
      </div>
      <div className="ct-actions" role="group" aria-label="Watermark presets">
        <button type="button" className="ct-wm-preset" aria-pressed={allOn} disabled={disabled}
          onClick={() => applyPreset({ visible: true, invisible: true, metadata: true })}>
          All protections
        </button>
        <button type="button" className="ct-wm-preset"
          aria-pressed={value.visible && !value.invisible && value.metadata} disabled={disabled}
          onClick={() => applyPreset({ visible: true, invisible: false, metadata: true })}>
          Visible + Metadata
        </button>
        <button type="button" className="ct-wm-preset"
          aria-pressed={!value.visible && value.invisible && !value.metadata} disabled={disabled}
          onClick={() => applyPreset({ visible: false, invisible: true, metadata: false })}>
          Invisible only
        </button>
      </div>
    </div>

    <div className="ct-wm-grid" role="group" aria-label="Watermark layer options">
      {layers.map(layer => {
        const active = value[layer.key];
        return <button key={layer.key} type="button" className="ct-wm-card" aria-pressed={active}
          disabled={disabled} onClick={() => toggle(layer.key)}>
          <span className="ct-wm-card-top">
            <strong>{layer.title}</strong>
            <span className="pill" data-state={active ? 'ACTIVE' : 'OFF'}>{active ? 'Enabled' : 'Off'}</span>
          </span>
          <small>{layer.detail}</small>
        </button>;
      })}
      <div className="ct-wm-card ct-wm-locked" aria-label="Besu two-gate commitment">
        <span className="ct-wm-card-top">
          <strong>Besu two-gate ledger</strong>
          <span className="pill" data-state="ACTIVE">Always on</span>
        </span>
        <small>Gate 1 permission + Gate 2 marked output SHA-256 anchored on-chain</small>
      </div>
    </div>
    {warning && <p role="status" className="ct-wm-note">{warning}</p>}
  </section>;
}

export function DocumentWatermarkSettings({ base, classificationLabel }: { base: string; classificationLabel: string }) {
  const action = useAction();
  const [notice, setNotice] = useState('');
  const [draft, setDraft] = useState<WatermarkOptions | null>(null);
  const query = useRead(async signal => {
    try {
      const r = await get(base + '/watermark-profile', signal);
      if (typeof r.visible !== 'boolean' || typeof r.invisible !== 'boolean' || typeof r.metadata !== 'boolean') {
        return null;
      }
      return { visible: r.visible, invisible: r.invisible, metadata: r.metadata } satisfies WatermarkOptions;
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return null;
      throw error;
    }
  }, base + '/wm');

  useEffect(() => {
    if (query.data) setDraft(query.data);
  }, [query.data]);

  if (query.data === null && !draft) return null;
  const current = draft ?? query.data;
  if (!current) return null;

  const dirty = query.data
    ? current.visible !== query.data.visible || current.invisible !== query.data.invisible || current.metadata !== query.data.metadata
    : false;

  return <section className="ct-wm-doc">
    <h2>Protection &amp; watermark profile</h2>
    <p>Changes apply to all future recipient VIEW and DOWNLOAD sessions for this version.</p>
    <WatermarkSelector classificationLabel={classificationLabel} value={current}
      onChange={next => { setNotice(''); setDraft(next); }} disabled={action.busy} />
    <div className="ct-actions">
      <button type="button" disabled={action.busy || !dirty} onClick={() => void action.run(async signal => {
        setNotice('');
        const saved = await post(base + '/watermark-profile', current, signal);
        if (typeof saved.visible === 'boolean' && typeof saved.invisible === 'boolean' && typeof saved.metadata === 'boolean') {
          setDraft({ visible: saved.visible, invisible: saved.invisible, metadata: saved.metadata });
        }
        setNotice('Saved watermark profile (' + formatWatermarks(current) + ').');
        query.refresh();
      })}>{action.busy ? 'Saving…' : 'Save watermark settings'}</button>
      {notice && <span role="status">{notice}</span>}
      {action.error && <span role="alert">{action.error}</span>}
    </div>
  </section>;
}
