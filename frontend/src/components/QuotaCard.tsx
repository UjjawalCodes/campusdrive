import { HardDrive, Sparkles } from 'lucide-react';
import { formatBytes } from '../api';
import type { UsageStats } from '../types';

export function QuotaCard({ usage }: { usage: UsageStats }) {
  const pct = Math.min(100, usage.percent_used);
  const fillClass = pct >= 90 ? 'progress-fill danger' : pct >= 70 ? 'progress-fill warn' : 'progress-fill';

  return (
    <section className="card">
      <h2 className="card-title">
        <span className="title-left">
          <span className="title-icon">
            <HardDrive size={15} />
          </span>
          Storage quota
        </span>
      </h2>

      <div className="quota-numbers">
        <span className="quota-big">{formatBytes(usage.used_bytes)}</span>
        <span className="quota-sub">of {usage.quota_mb} MB limit</span>
        <span className="tag quota-pct">{usage.percent_used}% used</span>
      </div>

      <div className="progress-track" aria-label="Storage quota usage">
        <div className={fillClass} style={{ width: `${pct}%` }} />
      </div>

      <div className="mini-metrics">
        <div className="mini-metric">
          <span className="label">Remaining</span>
          <span className="val">{formatBytes(usage.remaining_bytes)}</span>
        </div>
        <div className="mini-metric">
          <span className="label">Files / Versions</span>
          <span className="val">
            {usage.file_count} / {usage.version_count}
          </span>
        </div>
        <div className="mini-metric">
          <span className="label">Members</span>
          <span className="val">{usage.member_count}</span>
        </div>
      </div>

      {usage.saved_by_deduplication_bytes > 0 && (
        <div className="dedupe-note">
          <Sparkles size={13} />
          Deduplication saved {formatBytes(usage.saved_by_deduplication_bytes)}
        </div>
      )}
    </section>
  );
}
