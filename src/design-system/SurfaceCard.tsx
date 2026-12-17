import type { ReactNode } from 'react';

export type SurfaceTone = 'glass' | 'paper' | 'navy';

export function SurfaceCard({
  tone = 'glass',
  className = '',
  children,
}: {
  tone?: SurfaceTone;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`ct-ds-surface ct-ds-surface-${tone} ${className}`.trim()}>
      {children}
    </div>
  );
}
