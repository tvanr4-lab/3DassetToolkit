import React, { useRef, useState } from 'react';
import { Upload } from 'lucide-react';

interface DropZoneProps {
  accept?: string;
  multiple?: boolean;
  onFiles: (files: File[]) => void;
  title: string;
  subtitle?: string;
  compact?: boolean;
  className?: string;
}

export const DropZone: React.FC<DropZoneProps> = ({
  accept,
  multiple = false,
  onFiles,
  title,
  subtitle,
  compact = false,
  className = '',
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length > 0) onFiles(multiple ? files : [files[0]]);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length > 0) onFiles(multiple ? files : [files[0]]);
    e.target.value = '';
  };

  return (
    <div
      onClick={() => inputRef.current?.click()}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`cursor-pointer rounded-lg border-2 border-dashed transition-colors ${
        isDragging
          ? 'border-orange-500 bg-orange-500/10'
          : 'border-[#3a3a44] bg-[#202025] hover:border-orange-500/60 hover:bg-[#24242b]'
      } ${compact ? 'px-3 py-3' : 'px-6 py-8'} flex flex-col items-center justify-center text-center ${className}`}
    >
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        onChange={handleChange}
        className="hidden"
      />
      <Upload
        className={`${compact ? 'h-4 w-4 mb-1' : 'h-7 w-7 mb-2'} ${
          isDragging ? 'text-orange-400' : 'text-zinc-400'
        }`}
      />
      <p className={`${compact ? 'text-xs' : 'text-sm'} font-medium text-zinc-200`}>{title}</p>
      {subtitle && <p className="mt-1 text-xs text-zinc-500">{subtitle}</p>}
    </div>
  );
};
