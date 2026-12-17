/**
 * CipherTrace Reusable Design System Tokens (Phase 1 -> Phase 2+ Auth & Dashboards).
 * Aligned with Handbook 1 §03: Navy/White enterprise surfaces + Obsidian 3D showcase,
 * restrained orange emphasis, cryptographic cyan, accessible focus rings, and strict
 * status semantics (never green for pending/unknown).
 */
export const CT_TOKENS = {
  colors: {
    navy950: '#060913',
    navy900: '#0b1324',
    navy800: '#13203b',
    navy700: '#1e3156',
    white: '#ffffff',
    slate50: '#f8fafc',
    slate200: '#e2e8f0',
    slate400: '#94a3b8',
    slate600: '#475569',
    slate900: '#0f172a',
    orange500: '#f97316',
    orange600: '#ea580c',
    cyan400: '#38bdf8',
    cyan500: '#0ea5e9',
    indigo400: '#818cf8',
    emerald500: '#10b981',
    amber700: '#b45309',
    red700: '#b91c1c',
  },
  radii: {
    sm: '6px',
    md: '10px',
    lg: '14px',
    xl: '18px',
    pill: '999px',
  },
} as const;
