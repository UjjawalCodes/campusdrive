import { Download, X } from 'lucide-react';
import { api } from '../api';
import type { FileItem } from '../types';

export function PreviewModal({ file, onClose }: { file: FileItem; onClose: () => void }) {
  const inlineUrl = api.getDownloadUrl(file.id, undefined, true);
  const downloadUrl = api.getDownloadUrl(file.id);
  const isPdf = file.extension.toLowerCase() === 'pdf';

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Preview — {file.name}</h2>
          <div className="actions-row">
            <a className="btn btn-ghost" href={downloadUrl} target="_blank" rel="noreferrer">
              <Download size={14} /> Download
            </a>
            <button type="button" className="btn-icon" aria-label="Close preview" onClick={onClose}>
              <X size={16} />
            </button>
          </div>
        </div>

        {isPdf ? (
          <iframe className="preview-frame" src={inlineUrl} title={file.name} />
        ) : (
          <img className="preview-img" src={inlineUrl} alt={file.name} />
        )}
      </div>
    </div>
  );
}
