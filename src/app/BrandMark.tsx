export function BrandMark() {
  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      aria-hidden="true"
    >
      {[1, 0.694, 0.388].map((scale) => (
        <polygon
          key={scale}
          transform={`translate(20 20) scale(${scale})`}
          points="13.86,-8 0,-16 -13.86,-8 -13.86,8 0,16 13.86,8"
        />
      ))}
    </svg>
  );
}
