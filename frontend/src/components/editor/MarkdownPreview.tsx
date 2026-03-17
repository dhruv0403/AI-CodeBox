import { useEffect, useRef, useState, useCallback } from 'react';
import ReactMarkdown from 'react-markdown';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { oneDark, oneLight } from 'react-syntax-highlighter/dist/esm/styles/prism';

interface MarkdownPreviewProps {
  content: string;
  theme: 'light' | 'dark';
  visible: boolean;
  onScroll?: (scrollFraction: number) => void;
  scrollToFraction?: number;
}

export default function MarkdownPreview({
  content,
  theme,
  visible,
  onScroll,
  scrollToFraction,
}: MarkdownPreviewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [debouncedContent, setDebouncedContent] = useState(content);
  const isScrollingRef = useRef(false);

  // Debounce content updates (300ms)
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedContent(content), 300);
    return () => clearTimeout(timer);
  }, [content]);

  // Handle scroll sync from editor
  useEffect(() => {
    if (scrollToFraction == null || !containerRef.current || isScrollingRef.current) return;
    const el = containerRef.current;
    const maxScroll = el.scrollHeight - el.clientHeight;
    if (maxScroll > 0) {
      el.scrollTop = scrollToFraction * maxScroll;
    }
  }, [scrollToFraction]);

  // Emit scroll fraction to parent
  const handleScroll = useCallback(() => {
    if (!containerRef.current || !onScroll) return;
    isScrollingRef.current = true;
    const el = containerRef.current;
    const maxScroll = el.scrollHeight - el.clientHeight;
    const fraction = maxScroll > 0 ? el.scrollTop / maxScroll : 0;
    onScroll(fraction);
    setTimeout(() => { isScrollingRef.current = false; }, 50);
  }, [onScroll]);

  if (!visible) return null;

  const isDark = theme === 'dark';

  return (
    <div
      ref={containerRef}
      onScroll={handleScroll}
      className={`overflow-y-auto p-6 ${
        isDark ? 'bg-slate-900 text-slate-200' : 'bg-white text-slate-800'
      }`}
      style={{ height: '100%' }}
    >
      <div className={`prose prose-sm max-w-none ${isDark ? 'prose-invert' : ''} 
        prose-headings:font-semibold prose-a:text-cyan-600 dark:prose-a:text-cyan-400
        prose-code:text-cyan-700 dark:prose-code:text-cyan-300
        prose-code:bg-slate-100 dark:prose-code:bg-slate-700 prose-code:px-1 prose-code:py-0.5 prose-code:rounded
        prose-code:before:content-none prose-code:after:content-none
        prose-pre:p-0 prose-pre:bg-transparent
        prose-table:border-collapse prose-th:border prose-th:border-slate-300 dark:prose-th:border-slate-600
        prose-th:px-3 prose-th:py-2 prose-th:bg-slate-50 dark:prose-th:bg-slate-800
        prose-td:border prose-td:border-slate-300 dark:prose-td:border-slate-600 prose-td:px-3 prose-td:py-2
        prose-blockquote:border-l-cyan-500 prose-hr:border-slate-300 dark:prose-hr:border-slate-600`}
      >
        <ReactMarkdown
          components={{
            code({ className, children, ...props }) {
              const match = /language-(\w+)/.exec(className || '');
              const codeStr = String(children).replace(/\n$/, '');
              if (match) {
                return (
                  <SyntaxHighlighter
                    style={isDark ? oneDark : oneLight}
                    language={match[1]}
                    PreTag="div"
                    customStyle={{ margin: 0, borderRadius: '0.375rem', fontSize: '12px' }}
                  >
                    {codeStr}
                  </SyntaxHighlighter>
                );
              }
              return <code className={className} {...props}>{children}</code>;
            },
          }}
        >
          {debouncedContent}
        </ReactMarkdown>
      </div>
    </div>
  );
}
