const PALETTES = [
  ["#d4eedd", "#1d6440"],
  ["#fbecb2", "#7a5800"],
  ["#e4defa", "#5140a0"],
  ["#dbe9fb", "#1f4f8f"],
  ["#fde0d2", "#9a3f1c"],
] as const;

/** A pixel avatar: a mirrored 5×5 grid from a hash of the seed (a member id, so the same person looks the same everywhere), in one of the spec pastels. */
export function pixelAvatar(seed: string): { background: string; ink: string; cells: [number, number][] } {
  let h = 2166136261;
  for (const c of seed) {
    h ^= c.charCodeAt(0);
    h = Math.imul(h, 16777619) >>> 0;
  }
  const [background, ink] = PALETTES[h % PALETTES.length]!;
  const cells: [number, number][] = [];
  for (let y = 0; y < 5; y++) {
    for (let x = 0; x < 3; x++) {
      if ((h >>> (y * 3 + x + 3)) & 1) {
        cells.push([x, y]);
        if (x < 2) cells.push([4 - x, y]);
      }
    }
  }
  return { background, ink, cells };
}

export function Avatar({ seed, size = 30 }: { seed: string; size?: number }) {
  const { background, ink, cells } = pixelAvatar(seed);
  return (
    <span className="avatar" style={{ width: size, height: size }} aria-hidden="true">
      <svg viewBox="-1 -1 7 7">
        <rect x="-1" y="-1" width="7" height="7" fill={background} />
        <g fill={ink}>
          {cells.map(([x, y]) => (
            <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" />
          ))}
        </g>
      </svg>
    </span>
  );
}
