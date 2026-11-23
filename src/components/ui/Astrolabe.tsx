/** Rotating gilded astrolabe used as a loading spinner. */
export function Astrolabe({ size = 120, className = "" }: { size?: number; className?: string }) {
  const ticks = Array.from({ length: 48 });
  const runes = Array.from({ length: 12 });
  return (
    <div className={`relative ${className}`} style={{ width: size, height: size }} aria-hidden>
      <div className="absolute -inset-6 rounded-full bg-[radial-gradient(circle,rgba(243,210,122,0.25),transparent_65%)] animate-glow-pulse" />
      {/* outer tick ring */}
      <svg viewBox="0 0 200 200" className="absolute inset-0 h-full w-full animate-spin-slow">
        <circle cx="100" cy="100" r="96" fill="none" stroke="#d4a24c" strokeOpacity="0.7" strokeWidth="1.5" />
        <circle cx="100" cy="100" r="88" fill="none" stroke="#8a5a1c" strokeWidth="1" />
        {ticks.map((_, i) => {
          const a = (i / ticks.length) * Math.PI * 2;
          const long = i % 4 === 0;
          const r1 = long ? 80 : 84;
          return (
            <line
              key={i}
              x1={(100 + Math.cos(a) * r1).toFixed(2)}
              y1={(100 + Math.sin(a) * r1).toFixed(2)}
              x2={(100 + Math.cos(a) * 88).toFixed(2)}
              y2={(100 + Math.sin(a) * 88).toFixed(2)}
              stroke="#f3d27a"
              strokeOpacity={long ? 0.9 : 0.45}
              strokeWidth={long ? 1.6 : 1}
            />
          );
        })}
      </svg>
      {/* rune ring (counter-rotating) */}
      <svg viewBox="0 0 200 200" className="absolute inset-0 h-full w-full animate-spin-rev">
        <circle cx="100" cy="100" r="66" fill="none" stroke="#d4a24c" strokeOpacity="0.5" strokeDasharray="2 5" />
        {runes.map((_, i) => {
          const a = (i / runes.length) * Math.PI * 2 - Math.PI / 2;
          const x = 100 + Math.cos(a) * 72;
          const y = 100 + Math.sin(a) * 72;
          return i % 3 === 0 ? (
            <polygon
              key={i}
              points={`${x.toFixed(2)},${(y - 5).toFixed(2)} ${(x + 3.5).toFixed(2)},${y.toFixed(2)} ${x.toFixed(2)},${(y + 5).toFixed(2)} ${(x - 3.5).toFixed(2)},${y.toFixed(2)}`}
              fill="#f3d27a"
            />
          ) : (
            <circle key={i} cx={x.toFixed(2)} cy={y.toFixed(2)} r="1.8" fill="#f3d27a" fillOpacity="0.7" />
          );
        })}
      </svg>
      {/* inner compass star */}
      <svg viewBox="0 0 200 200" className="absolute inset-0 h-full w-full" style={{ animation: "spin-slow 7s linear infinite" }}>
        <circle cx="100" cy="100" r="52" fill="rgba(14,12,21,0.85)" stroke="#d4a24c" strokeWidth="1.5" />
        <polygon points="100,52 108,100 100,148 92,100" fill="url(#astro-g)" />
        <polygon points="52,100 100,92 148,100 100,108" fill="url(#astro-g)" opacity="0.65" />
        <circle cx="100" cy="100" r="6" fill="#f3d27a" />
        <defs>
          <linearGradient id="astro-g" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#fff1bf" />
            <stop offset="0.5" stopColor="#d4a24c" />
            <stop offset="1" stopColor="#6b4413" />
          </linearGradient>
        </defs>
      </svg>
    </div>
  );
}
