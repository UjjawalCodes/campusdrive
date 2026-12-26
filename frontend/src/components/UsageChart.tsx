import { TrendingUp } from 'lucide-react';
import { formatBytes } from '../api';
import type { UsageStats } from '../types';

/** Lightweight inline SVG area chart showing tenant storage consumption over time. */
export function UsageChart({ usage }: { usage: UsageStats }) {
  const points = usage.history.length > 0
    ? usage.history
    : [{ action: 'start', fileName: null, usedBytes: 0, createdAt: new Date().toISOString() }];

  const width = 520;
  const height = 172;
  const padX = 46;
  const padY = 18;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const maxY = Math.max(
    usage.quota_bytes * 0.25,
    ...points.map((p) => p.usedBytes * 1.15)
  );

  const coords = points.map((p, idx) => {
    const x = points.length === 1 ? padX + innerW / 2 : padX + (idx / (points.length - 1)) * innerW;
    const y = padY + innerH - (p.usedBytes / maxY) * innerH;
    return { x, y, ...p };
  });

  const linePath = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ');
  const areaPath =
    coords.length > 1
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padY + innerH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padY + innerH).toFixed(1)} Z`
      : '';

  return (
    <section className="card">
      <h2 className="card-title">
        <span className="title-left">
          <span className="title-icon">
            <TrendingUp size={15} />
          </span>
          Usage over time
        </span>
        <span className="tag">
          {points.length} snapshot{points.length === 1 ? '' : 's'}
        </span>
      </h2>

      <div className="chart-wrap">
        <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Storage usage over time">
          <defs>
            <linearGradient id="usageGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#2c7a57" stopOpacity="0.32" />
              <stop offset="100%" stopColor="#2c7a57" stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {/* Horizontal guide lines */}
          {[0, 0.5, 1].map((ratio) => {
            const y = padY + innerH - ratio * innerH;
            return (
              <g key={ratio}>
                <line x1={padX} y1={y} x2={width - padX} y2={y} stroke="#dcd5c5" strokeDasharray="3 5" />
                <text x={padX - 8} y={y + 4} textAnchor="end" fontSize="11" fill="#6f7a71">
                  {formatBytes(Math.round(maxY * ratio))}
                </text>
              </g>
            );
          })}

          {areaPath && <path d={areaPath} fill="url(#usageGrad)" />}
          {coords.length > 1 && (
            <path
              d={linePath}
              fill="none"
              stroke="#1f513b"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {coords.map((c, idx) => (
            <g key={idx}>
              <circle cx={c.x} cy={c.y} r="7" fill="#d8f26a" opacity="0.35" />
              <circle cx={c.x} cy={c.y} r="3.5" fill="#1f513b" stroke="#fffdf8" strokeWidth="1.5">
                <title>{`${c.action}${c.fileName ? ` · ${c.fileName}` : ''}: ${formatBytes(c.usedBytes)}`}</title>
              </circle>
            </g>
          ))}
        </svg>
      </div>

      <p className="chart-foot">
        Tracks unique stored bytes per tenant after each upload, version restore, or delete.
      </p>
    </section>
  );
}
