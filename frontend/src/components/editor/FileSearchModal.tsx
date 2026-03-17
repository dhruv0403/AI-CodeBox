import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { fuzzyMatch, type FileItem, type FuzzyMatchResult } from '../../utils/fuzzyMatch';

interface FileSearchModalProps {
  files: FileItem[];
  isOpen: boolean;
  onClose: () => void;
  onSelectFile: (file: FileItem) => void;
}

function getFileIcon(filename: string): string {
  const ext = filename.split('.').pop()?.toLowerCase() ?? '';
  const icons: Record<string, string> = {
    py: '🐍', js: '📜', jsx: '⚛️', ts: '🔷', tsx: '⚛️',
    html: '🌐', css: '🎨', json: '📋', md: '📝',
    yml: '⚙️', yaml: '⚙️', txt: '📄', sh: '🖥️',
  };
  return icons[ext] ?? '📄';
}

export default function FileSearchModal({ files, isOpen, onClose, onSelectFile }: FileSearchModalProps) {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const results: FuzzyMatchResult[] = useMemo(
    () => fuzzyMatch(query, files),
    [query, files]
  );

  // Reset on open
  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [isOpen]);

  // Reset selection when results change
  useEffect(() => { setSelectedIndex(0); }, [results]);

  // Scroll selected item into view
  useEffect(() => {
    const el = listRef.current?.children[selectedIndex] as HTMLElement | undefined;
    el?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((i) => Math.min(i + 1, results.length - 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((i) => Math.max(i - 1, 0));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (results[selectedIndex]) {
          onSelectFile(results[selectedIndex].file);
          onClose();
        }
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    },
    [results, selectedIndex, onSelectFile, onClose]
  );

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-[15vh]" onClick={onClose}>
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" />
      <div
        className="relative w-[520px] max-h-[420px] bg-white dark:bg-slate-800 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-700 overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        {/* Search Input */}
        <div className="p-3 border-b border-slate-200 dark:border-slate-700">
          <div className="flex items-center gap-2">
            <span className="text-slate-400 text-sm">🔍</span>
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search files by name or path..."
              className="flex-1 bg-transparent text-slate-800 dark:text-slate-200 text-sm outline-none placeholder:text-slate-400"
              autoFocus
            />
            <kbd className="hidden sm:inline-block px-1.5 py-0.5 rounded text-[10px] font-mono bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-600">
              ESC
            </kbd>
          </div>
        </div>

        {/* Results */}
        <div ref={listRef} className="overflow-y-auto flex-1">
          {files.length === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-slate-400">No files available</div>
          ) : results.length === 0 && query ? (
            <div className="px-4 py-8 text-center text-sm text-slate-400">No matching files</div>
          ) : (
            results.map((result, i) => {
              const dirPath = result.file.path.includes('/')
                ? result.file.path.slice(0, result.file.path.lastIndexOf('/'))
                : '';
              const isSelected = i === selectedIndex;

              return (
                <button
                  key={result.file.id}
                  onClick={() => { onSelectFile(result.file); onClose(); }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 text-left transition ${
                    isSelected
                      ? 'bg-cyan-50 dark:bg-cyan-900/30 text-cyan-900 dark:text-cyan-200'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-700/50 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <span className="text-sm shrink-0">{getFileIcon(result.file.path.split('/').pop() ?? result.file.path)}</span>
                  <div className="min-w-0 flex-1">
                    <span className="text-sm font-medium">
                      {renderHighlighted(result.file.path, result.matchedIndices, result.file.path.lastIndexOf('/') + 1)}
                    </span>
                    {dirPath && (
                      <span className="ml-2 text-xs text-slate-400 dark:text-slate-500 truncate">
                        {dirPath}
                      </span>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-3 py-1.5 border-t border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 flex items-center gap-3 text-[10px] text-slate-400">
          <span>↑↓ navigate</span>
          <span>↵ open</span>
          <span>esc close</span>
          <span className="ml-auto">{results.length} file{results.length !== 1 ? 's' : ''}</span>
        </div>
      </div>
    </div>
  );
}

function renderHighlighted(path: string, matchedIndices: number[], filenameStart: number) {
  if (matchedIndices.length === 0) {
    const fileName = path.slice(filenameStart);
    return <>{fileName}</>;
  }

  const matchSet = new Set(matchedIndices);
  const chars: JSX.Element[] = [];

  // Only render the filename with highlights
  for (let i = filenameStart; i < path.length; i++) {
    if (matchSet.has(i)) {
      chars.push(
        <span key={i} className="text-cyan-600 dark:text-cyan-400 font-semibold">
          {path[i]}
        </span>
      );
    } else {
      chars.push(<span key={i}>{path[i]}</span>);
    }
  }

  return <>{chars}</>;
}
