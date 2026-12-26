import { useState } from 'react';
import { Check, Clock, Copy, X } from 'lucide-react';
import type { FileItem, ShareLinkResponse } from '../types';

interface Props {
  file: FileItem;
  share: ShareLinkResponse;
  onClose: () => void;
}

export function ShareModal({ file, share, onClose }: Props) {
  const [copied, setCopied] = useState(false);

  async function copyUrl() {
    await navigator.clipboard.writeText(share.share_url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Expiring share link</h2>
          <button type="button" className="btn-icon" aria-label="Close share link" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <p className="modal-sub">
          Anyone with this link can download <strong>{file.name}</strong> (v{share.version_number}) until it expires.
        </p>

        <div className="share-box">
          <input type="text" readOnly value={share.share_url} onFocus={(e) => e.target.select()} aria-label="Share link" />
          <button type="button" className="btn btn-primary" onClick={copyUrl}>
            {copied ? <Check size={15} /> : <Copy size={15} />}
            {copied ? 'Copied' : 'Copy link'}
          </button>
        </div>

        <div className="expiry-note">
          <Clock size={14} />
          Expires in {share.expires_in_minutes} minutes ({new Date(share.expires_at).toLocaleTimeString()}). After
          expiry, the link returns HTTP 410.
        </div>
      </div>
    </div>
  );
}
