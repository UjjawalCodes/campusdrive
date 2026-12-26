import { Download, RotateCcw, X } from 'lucide-react';
import { api, formatBytes } from '../api';
import type { FileItem, FileVersion } from '../types';

interface Props {
  file: FileItem;
  versions: FileVersion[];
  restoring: boolean;
  onRestore: (versionNumber: number) => void;
  onClose: () => void;
}

export function VersionModal({ file, versions, restoring, onRestore, onClose }: Props) {
  const latestNum = versions[0]?.version_number;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Version history — {file.name}</h2>
          <button type="button" className="btn-icon" aria-label="Close version history" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <p className="modal-sub">
          Up to 3 latest versions are kept. Older versions are automatically removed from cloud storage.
        </p>

        {versions.map((v) => {
          const isLatest = v.version_number === latestNum;
          return (
            <div className="version-row" key={v.id}>
              <div className="version-info">
                <div className="version-title">
                  <strong>v{v.version_number}</strong>
                  {isLatest && <span className="tag">Latest</span>}
                  {v.deduplicated && <span className="tag dedupe">Deduplicated</span>}
                </div>
                <div className="version-meta">
                  {formatBytes(v.size_bytes)} · {v.uploaded_by_name} · {new Date(v.created_at).toLocaleString()}
                </div>
              </div>
              <div className="actions-row">
                <a
                  className="btn-icon"
                  title={`Download v${v.version_number}`}
                  aria-label={`Download version ${v.version_number}`}
                  href={api.getDownloadUrl(file.id, v.version_number)}
                  target="_blank"
                  rel="noreferrer"
                >
                  <Download size={14} />
                </a>
                {!isLatest && (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    disabled={restoring}
                    onClick={() => onRestore(v.version_number)}
                  >
                    <RotateCcw size={13} /> Restore
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
