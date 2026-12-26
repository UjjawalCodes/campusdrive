import { useRef, useState, type DragEvent } from 'react';
import { FolderOpen, UploadCloud } from 'lucide-react';

interface Props {
  uploading: boolean;
  onFileSelected: (file: File) => void;
  allowedTypes: string[];
  maxVersions: number;
}

export function UploadDropzone({ uploading, onFileSelected, allowedTypes, maxVersions }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    if (uploading) return;
    const file = e.dataTransfer.files?.[0];
    if (file) onFileSelected(file);
  }

  return (
    <div
      className={`dropzone ${dragging ? 'active' : ''}`}
      onClick={() => !uploading && inputRef.current?.click()}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => e.key === 'Enter' && !uploading && inputRef.current?.click()}
    >
      <input
        ref={inputRef}
        type="file"
        hidden
        accept={allowedTypes.map((ext) => `.${ext}`).join(',')}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onFileSelected(file);
          e.target.value = '';
        }}
      />

      <div className="dropzone-icon">
        <UploadCloud size={24} />
      </div>

      <div className="dropzone-copy">
        <h3>{uploading ? 'Uploading to cloud storage…' : 'Drop a file here to add it to the vault'}</h3>
        <p>
          Re-uploading a file with the same name creates a new version. The latest {maxVersions} are kept,
          and identical files are deduplicated automatically.
        </p>
        <div className="dropzone-chips">
          {allowedTypes.map((t) => (
            <span className="dropzone-chip" key={t}>
              {t}
            </span>
          ))}
        </div>
      </div>

      <span className="dropzone-cta">
        <FolderOpen size={15} /> {uploading ? 'Working…' : 'Browse files'}
      </span>
    </div>
  );
}
