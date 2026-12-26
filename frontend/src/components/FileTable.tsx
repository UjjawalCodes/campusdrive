import { Download, Eye, History, Share2, Trash2 } from 'lucide-react';
import { api, formatBytes } from '../api';
import type { FileItem } from '../types';

interface Props {
  files: FileItem[];
  onPreview: (file: FileItem) => void;
  onShowVersions: (file: FileItem) => void;
  onShare: (file: FileItem) => void;
  onDelete: (file: FileItem) => void;
}

export function FileTable({ files, onPreview, onShowVersions, onShare, onDelete }: Props) {
  if (files.length === 0) {
    return (
      <div className="empty-state">
        <strong>Your vault is waiting</strong>
        <p>Upload a PDF, PNG, JPG, or DOCX above to store it in cloud object storage.</p>
      </div>
    );
  }

  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>File</th>
            <th>Version</th>
            <th>Size</th>
            <th className="col-uploader">Uploaded by</th>
            <th className="col-updated">Updated</th>
            <th style={{ textAlign: 'right' }}>Actions</th>
          </tr>
        </thead>
        <tbody>
          {files.map((file) => {
            const canPreview = ['pdf', 'png', 'jpg'].includes(file.extension.toLowerCase());
            return (
              <tr key={file.id}>
                <td>
                  <div className="file-name-cell">
                    <span className={`ext-chip ${file.extension.toLowerCase()}`}>{file.extension}</span>
                    <span className="file-name-text">{file.name}</span>
                    {file.latest_deduplicated && <span className="tag dedupe">Deduplicated</span>}
                  </div>
                </td>
                <td>
                  <span className="tag">
                    v{file.latest_version} · {file.version_count} kept
                  </span>
                </td>
                <td className="cell-muted">{formatBytes(file.latest_size_bytes)}</td>
                <td className="cell-muted col-uploader">{file.uploaded_by_name}</td>
                <td className="cell-date col-updated">{new Date(file.latest_uploaded_at).toLocaleString()}</td>
                <td>
                  <div className="actions-row">
                    {canPreview && (
                      <button
                        type="button"
                        className="btn-icon"
                        title="Preview in browser"
                        aria-label={`Preview ${file.name}`}
                        onClick={() => onPreview(file)}
                      >
                        <Eye size={15} />
                      </button>
                    )}
                    <a
                      className="btn-icon"
                      title="Download latest version"
                      aria-label={`Download ${file.name}`}
                      href={api.getDownloadUrl(file.id)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <Download size={15} />
                    </a>
                    <button
                      type="button"
                      className="btn-icon"
                      title="Version history"
                      aria-label={`Version history for ${file.name}`}
                      onClick={() => onShowVersions(file)}
                    >
                      <History size={15} />
                    </button>
                    <button
                      type="button"
                      className="btn-icon"
                      title="Create 10-min share link"
                      aria-label={`Share ${file.name}`}
                      onClick={() => onShare(file)}
                    >
                      <Share2 size={15} />
                    </button>
                    <button
                      type="button"
                      className="btn-icon danger"
                      title="Delete file"
                      aria-label={`Delete ${file.name}`}
                      onClick={() => onDelete(file)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
