import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface EditorSettingsState {
  inlineCompletionEnabled: boolean;
  markdownPreviewVisible: boolean;
  toggleInlineCompletion: () => void;
  toggleMarkdownPreview: () => void;
  setMarkdownPreviewVisible: (visible: boolean) => void;
}

export const useEditorSettingsStore = create<EditorSettingsState>()(
  persist(
    (set) => ({
      inlineCompletionEnabled: true,
      markdownPreviewVisible: true,
      toggleInlineCompletion: () =>
        set((s) => ({ inlineCompletionEnabled: !s.inlineCompletionEnabled })),
      toggleMarkdownPreview: () =>
        set((s) => ({ markdownPreviewVisible: !s.markdownPreviewVisible })),
      setMarkdownPreviewVisible: (visible) =>
        set({ markdownPreviewVisible: visible }),
    }),
    { name: 'ai-codebox-editor-settings' }
  )
);
