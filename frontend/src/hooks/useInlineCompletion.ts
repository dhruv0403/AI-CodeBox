import { useEffect, useRef, useCallback } from 'react';
import type * as monacoNs from 'monaco-editor';
import { completionService } from '../services/completionService';
import { extractContext, truncateSuggestion } from '../utils/editorHelpers';

interface UseInlineCompletionOptions {
  editorRef: React.MutableRefObject<monacoNs.editor.IStandaloneCodeEditor | null>;
  projectId: string;
  filePath: string | null;
  language: string;
  enabled: boolean;
  provider: string;
  model: string;
  onLoadingChange?: (loading: boolean) => void;
}

export function useInlineCompletion({
  editorRef,
  projectId,
  filePath,
  language,
  enabled,
  provider,
  model,
  onLoadingChange,
}: UseInlineCompletionOptions) {
  const abortRef = useRef<AbortController | null>(null);
  const disposableRef = useRef<monacoNs.IDisposable | null>(null);
  const suggestionRef = useRef<string>('');

  const fetchSuggestion = useCallback(
    async (
      content: string,
      line: number,
      signal: AbortSignal
    ): Promise<string> => {
      const { contentBefore, contentAfter } = extractContext(content, line - 1);
      const res = await completionService.getCompletion(
        {
          projectId,
          filePath: filePath ?? '',
          language,
          contentBefore,
          contentAfter,
          provider,
          model,
        },
        signal
      );
      if (!res.ok) return '';

      const reader = res.body?.getReader();
      if (!reader) return '';
      const dec = new TextDecoder();
      let buf = '';
      let suggestion = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split('\n');
        buf = lines.pop() || '';
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          try {
            const p = JSON.parse(line.slice(6));
            if (p.phase === 'completion' && p.content) suggestion += p.content;
            if (p.phase === 'done' && p.suggestion) suggestion = p.suggestion;
            if (p.phase === 'error') return '';
          } catch {
            /* skip malformed */
          }
        }
      }
      return truncateSuggestion(suggestion);
    },
    [projectId, filePath, language, provider, model]
  );

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor || !enabled || !filePath) {
      disposableRef.current?.dispose();
      disposableRef.current = null;
      return;
    }

    const monaco = (window as any).monaco as typeof monacoNs | undefined;
    if (!monaco) return;

    disposableRef.current?.dispose();

    const providerDisposable = monaco.languages.registerInlineCompletionsProvider(
      { pattern: '**' },
      {
        provideInlineCompletions: async (
          mdl: monacoNs.editor.ITextModel,
          position: monacoNs.Position,
          _ctx: monacoNs.languages.InlineCompletionContext,
          token: monacoNs.CancellationToken
        ) => {
          // Cancel previous request
          abortRef.current?.abort();
          const controller = new AbortController();
          abortRef.current = controller;

          // Debounce 300ms
          await new Promise<void>((resolve, reject) => {
            const timer = setTimeout(resolve, 300);
            token.onCancellationRequested(() => {
              clearTimeout(timer);
              reject(new Error('cancelled'));
            });
            controller.signal.addEventListener('abort', () => {
              clearTimeout(timer);
              reject(new Error('cancelled'));
            });
          });

          if (token.isCancellationRequested || controller.signal.aborted) {
            return { items: [] };
          }

          try {
            onLoadingChange?.(true);
            const content = mdl.getValue();
            const suggestion = await fetchSuggestion(
              content,
              position.lineNumber,
              controller.signal
            );
            onLoadingChange?.(false);

            if (!suggestion || token.isCancellationRequested) {
              return { items: [] };
            }

            suggestionRef.current = suggestion;
            return {
              items: [
                {
                  insertText: suggestion,
                  range: {
                    startLineNumber: position.lineNumber,
                    startColumn: position.column,
                    endLineNumber: position.lineNumber,
                    endColumn: position.column,
                  },
                },
              ],
            };
          } catch {
            onLoadingChange?.(false);
            return { items: [] };
          }
        },
        freeInlineCompletions: () => { /* required by Monaco API */ },
        disposeInlineCompletions: () => { /* required by Monaco API */ },
      } as unknown as monacoNs.languages.InlineCompletionsProvider
    );

    disposableRef.current = providerDisposable;

    return () => {
      abortRef.current?.abort();
      providerDisposable.dispose();
      disposableRef.current = null;
    };
  }, [editorRef, enabled, filePath, fetchSuggestion, onLoadingChange]);
}
