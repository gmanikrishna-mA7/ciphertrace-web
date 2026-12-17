const paths = {
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M15 15l6 6',
  clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M12 6v6l4 2',
  layers: 'M2 7l10-5 10 5-10 5z M2 12l10 5 10-5 M2 17l10 5 10-5',
  home: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  file: 'M5 2h9l5 5v15H5z M14 2v6h5 M9 12h6 M9 16h5',
  upload: 'M12 16V3m-5 5 5-5 5 5 M4 14v6h16v-6',
  people: 'M14 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M3 21v-2a6 5 0 0 1 6-5h2a6 5 0 0 1 6 5v2 M18 7h4m-2-2v4',
  cases: 'M2 6h8l2 2h10v12H2z M2 11h20',
  key: 'M13 13a6 6 0 1 0-2-2L3 19v3h4v-3h3v-3z M17 7h.1',
  profile: 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M4 21a8 6 0 0 1 16 0',
  help: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0 M9 9a3 3 0 1 1 5 2l-2 2v1 M12 17v.1',
  shield: 'M12 2 3 6v5q0 7 9 11 9-4 9-11V6z M8 12l3 3 5-6',
};

export function Icon({ name }: { name: keyof typeof paths }) {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={paths[name]} />
  </svg>;
}
