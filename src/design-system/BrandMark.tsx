export function SpecTag({ code }: { code: string }) {
  return <span className="ct-spec-tag">{code}</span>;
}

export function BrandMark({ subtitle }: { subtitle?: string }) {
  return (
    <span className="ct-brand">
      <span className="ct-brand-mark" aria-hidden="true">CT</span>
      <span style={{ whiteSpace: 'nowrap' }}>
        CipherTrace
        {subtitle ? (
          <span className="ct-brand-sub">{subtitle}</span>
        ) : null}
      </span>
    </span>
  );
}
