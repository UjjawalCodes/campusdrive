import type { ActivityEntry } from '../types';

export function ActivityFeed({ logs }: { logs: ActivityEntry[] }) {
  if (logs.length === 0) {
    return (
      <div className="empty-state">
        <strong>No activity yet</strong>
        <p>Uploads, downloads, shares and restores will appear here.</p>
      </div>
    );
  }

  return (
    <div className="activity-list">
      {logs.map((entry) => (
        <div className="activity-item" key={entry.id}>
          <div className="activity-main">
            <span className={`action-chip ${entry.action}`}>{entry.action.replace('_', ' ')}</span>
            <span className="activity-user">{entry.user_name}</span>
            {entry.file_name && <span className="activity-file">{entry.file_name}</span>}
            {entry.details && <span className="activity-details">— {entry.details}</span>}
          </div>
          <span className="activity-time">{new Date(entry.created_at).toLocaleString()}</span>
        </div>
      ))}
    </div>
  );
}
