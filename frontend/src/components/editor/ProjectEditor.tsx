import { useEffect, useMemo, useState, useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import Editor, { type OnMount } from '@monaco-editor/react';
import * as Diff from 'diff';
import ReactMarkdown from 'react-markdown';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { oneDark } from 'react-syntax-highlighter/dist/esm/styles/prism';
import { fileService } from '../../services/fileService';
import { projectService } from '../../services/projectService';
import { chatService } from '../../services/chatService';
import { executionService, agentService } from '../../services/executionService';
import { useThemeStore } from '../../stores/themeStore';
import { useEditorSettingsStore } from '../../stores/editorSettingsStore';
import { useInlineCompletion } from '../../hooks/useInlineCompletion';
import { isMarkdownFile } from '../../utils/editorHelpers';
import XTerminal from '../terminal/XTerminal';
import MarkdownPreview from './MarkdownPreview';
import FileSearchModal from './FileSearchModal';

// ─── Types ───────────────────────────────────────────────────
interface Project { id: string; name: string; }
interface FileItem { id: string; path: string; content: string; }
interface Message { id: string; role: 'user' | 'assistant' | 'system'; content: string; created_at: string; }
interface Session { id: string; title: string; created_at: string; messages: Message[]; }
type AgentPhase = 'idle' | 'planning' | 'generating' | 'review';
interface AgentEvent { phase?: 'plan' | 'apply' | 'done' | 'error'; content?: string; plan?: string; code?: string; done?: boolean; error?: string; }
interface ChatEvent { content?: string; done?: boolean; session_id?: string; error?: string; }

interface ReviewIssue {
  severity: 'critical' | 'warning' | 'info';
  line: number | null;
  category: string;
  message: string;
  suggestion: string;
}

interface ReviewEvent {
  phase?: 'reviewing' | 'done' | 'error';
  content?: string;
  issues?: ReviewIssue[];
  raw?: string;
  done?: boolean;
  error?: string;
}

interface PromptTemplate {
  id: string;
  name: string;
  category: string;
  icon: string;
  description: string;
  prompt: string;
}

interface FileOperation {
  path: string;
  action: 'create' | 'edit' | 'delete';
  content: string;
}

interface MultiFileEvent {
  phase?: 'plan' | 'apply_start' | 'apply_stream' | 'files' | 'done' | 'error';
  content?: string;
  plan?: string;
  files?: FileOperation[];
  done?: boolean;
  error?: string;
}

interface TreeNode {
  name: string;
  path: string;
  isFolder: boolean;
  children: TreeNode[];
  file?: FileItem;
}

// ─── Helpers ─────────────────────────────────────────────────
function buildFileTree(files: FileItem[]): TreeNode[] {
  const root: TreeNode[] = [];
  for (const file of files) {
    const parts = file.path.split('/');
    let current = root;
    for (let i = 0; i < parts.length; i++) {
      const name = parts[i];
      const isLast = i === parts.length - 1;
      const existing = current.find((n) => n.name === name && n.isFolder === !isLast);
      if (existing) {
        current = existing.children;
      } else {
        const node: TreeNode = {
          name,
          path: parts.slice(0, i + 1).join('/'),
          isFolder: !isLast,
          children: [],
          file: isLast ? file : undefined,
        };
        current.push(node);
        current = node.children;
      }
    }
  }
  // Sort: folders first, then alphabetical
  const sortTree = (nodes: TreeNode[]) => {
    nodes.sort((a, b) => {
      if (a.isFolder !== b.isFolder) return a.isFolder ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    nodes.forEach((n) => sortTree(n.children));
  };
  sortTree(root);
  return root;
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

function getLanguage(filename: string): string {
  const ext = filename.split('.').pop()?.toLowerCase() ?? '';
  const map: Record<string, string> = {
    js: 'javascript', jsx: 'javascript', ts: 'typescript', tsx: 'typescript',
    py: 'python', html: 'html', css: 'css', json: 'json', md: 'markdown',
    yml: 'yaml', yaml: 'yaml', sh: 'shell', txt: 'plaintext',
  };
  return map[ext] ?? 'plaintext';
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// ─── Markdown Chat Bubble ────────────────────────────────────
function ChatMarkdown({ content }: { content: string }) {
  return (
    <ReactMarkdown
      className="prose prose-sm prose-slate dark:prose-invert max-w-none break-words
        prose-p:my-1 prose-ul:my-1 prose-ol:my-1 prose-li:my-0.5
        prose-headings:my-2 prose-pre:my-2 prose-code:text-cyan-700 dark:prose-code:text-cyan-300
        prose-code:bg-slate-100 dark:prose-code:bg-slate-700 prose-code:px-1 prose-code:py-0.5 prose-code:rounded
        prose-code:before:content-none prose-code:after:content-none"
      components={{
        code({ className, children, ...props }) {
          const match = /language-(\w+)/.exec(className || '');
          const codeStr = String(children).replace(/\n$/, '');
          if (match) {
            return (
              <div className="relative group my-2">
                <div className="flex items-center justify-between bg-slate-800 text-slate-300 text-[10px] px-3 py-1 rounded-t-lg">
                  <span>{match[1]}</span>
                  <button
                    onClick={() => void navigator.clipboard.writeText(codeStr)}
                    className="opacity-0 group-hover:opacity-100 hover:text-white transition text-[10px]"
                  >
                    Copy
                  </button>
                </div>
                <SyntaxHighlighter
                  style={oneDark}
                  language={match[1]}
                  PreTag="div"
                  customStyle={{ margin: 0, borderTopLeftRadius: 0, borderTopRightRadius: 0, fontSize: '12px' }}
                >
                  {codeStr}
                </SyntaxHighlighter>
              </div>
            );
          }
          return <code className={className} {...props}>{children}</code>;
        },
      }}
    >
      {content}
    </ReactMarkdown>
  );
}

// ─── Folder Tree Component ───────────────────────────────────
function FolderTreeNode({
  node, currentFileId, onFileClick, onDeleteFile, expandedFolders, toggleFolder,
}: {
  node: TreeNode; currentFileId?: string;
  onFileClick: (file: FileItem) => void; onDeleteFile: (file: FileItem) => void;
  expandedFolders: Set<string>; toggleFolder: (path: string) => void;
}) {
  const isExpanded = expandedFolders.has(node.path);

  if (node.isFolder) {
    return (
      <div>
        <button
          onClick={() => toggleFolder(node.path)}
          className="flex items-center gap-1 w-full px-2 py-1 text-xs text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700 rounded"
        >
          <span className="text-[10px]">{isExpanded ? '▼' : '▶'}</span>
          <span>📁</span>
          <span className="truncate">{node.name}</span>
        </button>
        {isExpanded && (
          <div className="ml-3 border-l border-slate-200 dark:border-slate-700">
            {node.children.map((child) => (
              <FolderTreeNode
                key={child.path} node={child} currentFileId={currentFileId}
                onFileClick={onFileClick} onDeleteFile={onDeleteFile}
                expandedFolders={expandedFolders} toggleFolder={toggleFolder}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  const isActive = node.file?.id === currentFileId;
  return (
    <div className={`group flex items-center gap-1 rounded px-2 py-1 text-xs ${
      isActive ? 'bg-cyan-50 dark:bg-cyan-900/30 text-cyan-900 dark:text-cyan-300 font-medium' : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700'
    }`}>
      <span className="text-[10px]">{getFileIcon(node.name)}</span>
      <button onClick={() => node.file && onFileClick(node.file)} className="flex-1 text-left truncate">
        {node.name}
      </button>
      <button onClick={() => node.file && onDeleteFile(node.file)}
        className="opacity-0 group-hover:opacity-100 text-rose-500 hover:text-rose-700 text-[10px]">✕</button>
    </div>
  );
}

// ─── Main Component ──────────────────────────────────────────
export default function ProjectEditor() {
  const { projectId } = useParams<{ projectId: string }>();
  const navigate = useNavigate();
  const chatEndRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<any>(null);
  const { theme, toggleTheme } = useThemeStore();

  const [project, setProject] = useState<Project | null>(null);
  const [files, setFiles] = useState<FileItem[]>([]);
  const [currentFile, setCurrentFile] = useState<FileItem | null>(null);
  const [content, setContent] = useState('');

  // Multi-tab state
  const [openTabs, setOpenTabs] = useState<FileItem[]>([]);
  const [tabContents, setTabContents] = useState<Record<string, string>>({});

  // Folder tree state
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(new Set());

  // Status bar state
  const [cursorLine, setCursorLine] = useState(1);
  const [cursorCol, setCursorCol] = useState(1);
  const [lastSaveTime, setLastSaveTime] = useState<Date | null>(null);

  const [showNewFile, setShowNewFile] = useState(false);
  const [newFileName, setNewFileName] = useState('');
  const [saving, setSaving] = useState(false);

  const [showChat, setShowChat] = useState(false);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
  const [chatInput, setChatInput] = useState('');
  const [sending, setSending] = useState(false);
  const [chatWidth, setChatWidth] = useState(430);
  const [isResizing, setIsResizing] = useState(false);
  const [streamingContent, setStreamingContent] = useState('');
  const [showSessionList, setShowSessionList] = useState(false);

  const [selectedProvider, setSelectedProvider] = useState('openai');
  const [selectedModel, setSelectedModel] = useState('gpt-4-turbo');

  const [showTerminal, setShowTerminal] = useState(false);
  const [runStdin, setRunStdin] = useState('');
  const [executing, setExecuting] = useState(false);

  const [agentMode, setAgentMode] = useState(false);
  const [agentInstruction, setAgentInstruction] = useState('');
  const [agentPhase, setAgentPhase] = useState<AgentPhase>('idle');
  const [agentPlan, setAgentPlan] = useState('');
  const [agentProposal, setAgentProposal] = useState('');
  const [agentProcessing, setAgentProcessing] = useState(false);
  const [agentError, setAgentError] = useState('');
  const [reviewOriginal, setReviewOriginal] = useState('');
  const [showDiff, setShowDiff] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');

  // Multi-file agent state
  const [multiFileMode, setMultiFileMode] = useState(false);
  const [multiFilePlan, setMultiFilePlan] = useState('');
  const [multiFileOps, setMultiFileOps] = useState<FileOperation[]>([]);
  const [multiFileStream, setMultiFileStream] = useState('');
  const [multiFileProcessing, setMultiFileProcessing] = useState(false);
  const [multiFilePhase, setMultiFilePhase] = useState<'idle' | 'planning' | 'generating' | 'review'>('idle');
  const [multiFileError, setMultiFileError] = useState('');
  const [multiFileAccepted, setMultiFileAccepted] = useState<Set<number>>(new Set());

  // Code review state
  const [reviewIssues, setReviewIssues] = useState<ReviewIssue[]>([]);
  const [reviewStream, setReviewStream] = useState('');
  const [reviewProcessing, setReviewProcessing] = useState(false);
  const [showReviewPanel, setShowReviewPanel] = useState(false);
  const [reviewError, setReviewError] = useState('');

  // Prompt templates state
  const [promptTemplates, setPromptTemplates] = useState<PromptTemplate[]>([]);
  const [showTemplates, setShowTemplates] = useState(false);
  const [templateFilter, setTemplateFilter] = useState('');

  // File search modal state
  const [showFileSearch, setShowFileSearch] = useState(false);

  // Inline completion loading state
  const [completionLoading, setCompletionLoading] = useState(false);

  // Markdown preview state
  const [previewScrollFraction, setPreviewScrollFraction] = useState<number | undefined>();
  const [mdPreviewWidth, setMdPreviewWidth] = useState(50); // percentage
  const [isResizingPreview, setIsResizingPreview] = useState(false);

  // Editor settings store
  const { inlineCompletionEnabled, markdownPreviewVisible, toggleInlineCompletion, toggleMarkdownPreview } = useEditorSettingsStore();

  const models: Record<string, string[]> = {
    openai: ['gpt-4-turbo', 'gpt-4', 'gpt-3.5-turbo'],
    anthropic: ['claude-3-5-sonnet-20241022', 'claude-3-opus-20240229', 'claude-3-haiku-20240307'],
    google: ['gemini-1.5-flash', 'gemini-1.5-pro', 'gemini-1.0-pro'],
    groq: ['llama-3.3-70b-versatile', 'mixtral-8x7b-32768', 'gemma2-9b-it'],
  };

  const currentSession = useMemo(
    () => sessions.find((s) => s.id === currentSessionId) ?? null,
    [sessions, currentSessionId]
  );

  const fileTree = useMemo(() => buildFileTree(files), [files]);

  const isTabDirty = (fileId: string) => {
    const file = files.find((f) => f.id === fileId);
    const tabContent = tabContents[fileId];
    return file && tabContent !== undefined && tabContent !== file.content;
  };

  // ─── Effects ─────────────────────────────────────────────
  useEffect(() => {
    if (projectId) { void loadProject(); void loadFiles(); void loadSessions(); void loadTemplates(); }
  }, [projectId]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [streamingContent, currentSession]);

  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      if (!isResizing) return;
      const w = window.innerWidth - e.clientX;
      if (w >= 320 && w <= 760) setChatWidth(w);
    };
    const onMouseUp = () => setIsResizing(false);
    if (isResizing) {
      document.addEventListener('mousemove', onMouseMove);
      document.addEventListener('mouseup', onMouseUp);
    }
    return () => { document.removeEventListener('mousemove', onMouseMove); document.removeEventListener('mouseup', onMouseUp); };
  }, [isResizing]);

  // ─── Inline Completion Hook ──────────────────────────────
  useInlineCompletion({
    editorRef,
    projectId: projectId ?? '',
    filePath: currentFile?.path ?? null,
    language: currentFile ? getLanguage(currentFile.path) : 'plaintext',
    enabled: inlineCompletionEnabled,
    provider: selectedProvider,
    model: selectedModel,
    onLoadingChange: setCompletionLoading,
  });

  // ─── Cmd+P File Search Shortcut ──────────────────────────
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'p') {
        e.preventDefault();
        setShowFileSearch((p) => !p);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  // ─── Markdown Preview Resize ─────────────────────────────
  useEffect(() => {
    if (!isResizingPreview) return;
    const onMouseMove = (e: MouseEvent) => {
      const mainEl = document.getElementById('editor-main-area');
      if (!mainEl) return;
      const rect = mainEl.getBoundingClientRect();
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      if (pct >= 25 && pct <= 75) setMdPreviewWidth(100 - pct);
    };
    const onMouseUp = () => setIsResizingPreview(false);
    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
    return () => { document.removeEventListener('mousemove', onMouseMove); document.removeEventListener('mouseup', onMouseUp); };
  }, [isResizingPreview]);

  // Auto-hide markdown preview when switching to non-markdown file
  const showMdPreview = currentFile ? isMarkdownFile(currentFile.path) && markdownPreviewVisible : false;

  // ─── Data Loading ────────────────────────────────────────
  const loadProject = async () => {
    if (!projectId) return;
    try { setProject(await projectService.get(projectId) as Project); }
    catch { setStatusMessage('Failed to load project'); navigate('/'); }
  };

  const loadFiles = async () => {
    if (!projectId) return;
    try {
      const data = (await fileService.list(projectId)) as FileItem[];
      setFiles(data);
      if (currentFile) {
        const still = data.find((f) => f.id === currentFile.id);
        if (still) { setCurrentFile(still); setContent(still.content); }
      }
    } catch { setStatusMessage('Failed to load files'); }
  };

  const loadSessions = async (preferredId?: string) => {
    if (!projectId) return;
    try {
      const data = (await chatService.listSessions(projectId)) as Session[];
      setSessions(data);
      const target = preferredId ?? currentSessionId;
      if (target && data.some((s) => s.id === target)) setCurrentSessionId(target);
      else if (data.length > 0) setCurrentSessionId(data[0].id);
      else setCurrentSessionId(null);
    } catch { setStatusMessage('Failed to load chat sessions'); }
  };

  // ─── Folder Tree ─────────────────────────────────────────
  const toggleFolder = (path: string) => {
    setExpandedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path); else next.add(path);
      return next;
    });
  };

  // ─── Tab / File Management ───────────────────────────────
  const openFileInTab = (file: FileItem) => {
    if (!openTabs.find((t) => t.id === file.id)) {
      setOpenTabs((prev) => [...prev, file]);
    }
    if (!(file.id in tabContents)) {
      setTabContents((prev) => ({ ...prev, [file.id]: file.content }));
    }
    setCurrentFile(file);
    setContent(tabContents[file.id] ?? file.content);
    setShowDiff(false);
  };

  const closeTab = (fileId: string) => {
    if (isTabDirty(fileId)) {
      if (!window.confirm('Unsaved changes will be lost. Close anyway?')) return;
    }
    const remaining = openTabs.filter((t) => t.id !== fileId);
    setOpenTabs(remaining);
    setTabContents((prev) => { const next = { ...prev }; delete next[fileId]; return next; });
    if (currentFile?.id === fileId) {
      if (remaining.length > 0) {
        const last = remaining[remaining.length - 1];
        setCurrentFile(last);
        setContent(tabContents[last.id] ?? last.content);
      } else {
        setCurrentFile(null);
        setContent('');
      }
    }
  };

  const handleFileClick = async (file: FileItem) => {
    openFileInTab(file);
    // Auto-expand parent folders
    const parts = file.path.split('/');
    if (parts.length > 1) {
      setExpandedFolders((prev) => {
        const next = new Set(prev);
        for (let i = 1; i < parts.length; i++) next.add(parts.slice(0, i).join('/'));
        return next;
      });
    }
  };

  const handleSave = async () => {
    if (!projectId || !currentFile) return;
    setSaving(true); setStatusMessage('');
    try {
      await fileService.update(projectId, currentFile.path, content);
      setFiles((prev) => prev.map((f) => (f.id === currentFile.id ? { ...f, content } : f)));
      setCurrentFile((prev) => (prev ? { ...prev, content } : null));
      setTabContents((prev) => ({ ...prev, [currentFile.id]: content }));
      setLastSaveTime(new Date());
      setStatusMessage('File saved');
    } catch { setStatusMessage('Failed to save file'); }
    finally { setSaving(false); }
  };

  const handleCreateFile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectId || !newFileName.trim()) return;
    try {
      const file = (await fileService.create(projectId, newFileName.trim(), '')) as FileItem;
      setFiles((prev) => [...prev, file]);
      openFileInTab(file);
      setNewFileName(''); setShowNewFile(false);
      setStatusMessage('File created');
    } catch { setStatusMessage('Failed to create file'); }
  };

  const handleDeleteFile = async (file: FileItem) => {
    if (!projectId || !window.confirm(`Delete ${file.path}?`)) return;
    try {
      await fileService.delete(projectId, file.path);
      setFiles((prev) => prev.filter((f) => f.id !== file.id));
      closeTab(file.id);
      setStatusMessage('File deleted');
    } catch { setStatusMessage('Failed to delete file'); }
  };

  const handleNewChat = () => { setCurrentSessionId(null); setStreamingContent(''); };

  const handleDeleteSession = async (sessionId: string) => {
    if (!projectId) return;
    try {
      await chatService.deleteSession(projectId, sessionId);
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      if (currentSessionId === sessionId) {
        const remaining = sessions.filter((s) => s.id !== sessionId);
        setCurrentSessionId(remaining.length > 0 ? remaining[0].id : null);
      }
    } catch { setStatusMessage('Failed to delete session'); }
  };

  // ─── Execution ───────────────────────────────────────────
  const handleRunCode = async () => {
    if (!projectId || !currentFile) return;
    setExecuting(true); setShowTerminal(true);
    try {
      const r = await executionService.runCode(projectId, content, getLanguage(currentFile.path), runStdin);
      // Write output to XTerm terminal
      const writeOutput = (window as any).__xtermWriteOutput;
      if (writeOutput) {
        writeOutput(r.stdout || '(no stdout)', r.stderr || '', r.exit_code, currentFile.path);
      }
    } catch (err) {
      const writeOutput = (window as any).__xtermWriteOutput;
      if (writeOutput) {
        writeOutput('', `Error: ${err instanceof Error ? err.message : 'Unknown'}`, 1, currentFile.path);
      }
    }
    finally { setExecuting(false); }
  };

  // ─── Chat Streaming ─────────────────────────────────────
  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectId || !chatInput.trim()) return;
    const msg = chatInput.trim(); setSending(true); setStatusMessage('');
    const tmp: Message = { id: `tmp-${Date.now()}`, role: 'user', content: msg, created_at: new Date().toISOString() };
    if (currentSession) {
      setSessions((prev) => prev.map((s) => s.id === currentSession.id ? { ...s, messages: [...s.messages, tmp] } : s));
    }
    setChatInput(''); setStreamingContent('');
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`http://localhost:8000/api/projects/${projectId}/chat/message`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ content: msg, session_id: currentSessionId, provider: selectedProvider, model: selectedModel }),
      });
      if (!res.ok) throw new Error('Failed to send');
      const reader = res.body?.getReader();
      if (!reader) throw new Error('No stream');
      const dec = new TextDecoder();
      let buf = '', acc = '', sid: string | undefined;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split('\n'); buf = lines.pop() || '';
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          try {
            const p = JSON.parse(line.slice(6)) as ChatEvent;
            if (p.error) throw new Error(p.error);
            if (p.content) { acc += p.content; setStreamingContent(acc); }
            if (p.session_id) sid = p.session_id;
            if (p.done) { setStreamingContent(''); await loadSessions(sid ?? currentSessionId ?? undefined); }
          } catch { /* skip malformed */ }
        }
      }
    } catch (err) { setStatusMessage(err instanceof Error ? err.message : 'Failed'); setChatInput(msg); }
    finally { setSending(false); }
  };

  // ─── Agent Functions ─────────────────────────────────────
  const runAgentPlan = async () => {
    if (!projectId || !currentFile || !agentInstruction.trim()) return;
    setAgentProcessing(true); setAgentError(''); setAgentPlan(''); setAgentProposal(''); setAgentPhase('planning'); setShowDiff(false);
    try {
      const res = await agentService.fixCode(projectId, agentInstruction, currentFile.path, content, selectedProvider, selectedModel, 'plan');
      if (!res.ok) throw new Error('Agent request failed');
      const reader = res.body?.getReader(); if (!reader) throw new Error('No stream');
      const dec = new TextDecoder(); let buf = '', plan = '';
      while (true) {
        const { done, value } = await reader.read(); if (done) break;
        buf += dec.decode(value, { stream: true }); const lines = buf.split('\n'); buf = lines.pop() || '';
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          const p = JSON.parse(line.slice(6)) as AgentEvent;
          if (p.error || p.phase === 'error') throw new Error(p.error ?? 'Agent failed');
          if (p.phase === 'plan' && p.content) { plan += p.content; setAgentPlan(plan); }
          if (p.phase === 'done') { setAgentPlan(p.plan ?? plan); setAgentPhase('idle'); }
        }
      }
    } catch (err) { setAgentError(err instanceof Error ? err.message : 'Agent failed'); setAgentPhase('idle'); }
    finally { setAgentProcessing(false); }
  };

  const runAgentGenerate = async () => {
    if (!projectId || !currentFile || !agentInstruction.trim() || !agentPlan.trim()) return;
    setAgentProcessing(true); setAgentError(''); setAgentProposal(''); setAgentPhase('generating'); setReviewOriginal(content); setShowDiff(false);
    try {
      const res = await agentService.fixCode(projectId, agentInstruction, currentFile.path, content, selectedProvider, selectedModel, 'apply', agentPlan);
      if (!res.ok) throw new Error('Agent request failed');
      const reader = res.body?.getReader(); if (!reader) throw new Error('No stream');
      const dec = new TextDecoder(); let buf = '', code = '';
      while (true) {
        const { done, value } = await reader.read(); if (done) break;
        buf += dec.decode(value, { stream: true }); const lines = buf.split('\n'); buf = lines.pop() || '';
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          const p = JSON.parse(line.slice(6)) as AgentEvent;
          if (p.error || p.phase === 'error') throw new Error(p.error ?? 'Agent failed');
          if (p.phase === 'apply' && p.content) code += p.content;
          if (p.phase === 'done') { setAgentPlan(p.plan ?? agentPlan); setAgentProposal(p.code ?? code); setAgentPhase('review'); setShowDiff(true); }
        }
      }
    } catch (err) { setAgentError(err instanceof Error ? err.message : 'Agent failed'); setAgentPhase('idle'); }
    finally { setAgentProcessing(false); }
  };

  const runAgentPlanAndGenerate = async () => {
    if (!projectId || !currentFile || !agentInstruction.trim()) return;
    setAgentProcessing(true); setAgentError(''); setAgentPlan(''); setAgentProposal(''); setAgentPhase('planning'); setShowDiff(false); setReviewOriginal(content);
    try {
      const res = await agentService.fixCode(projectId, agentInstruction, currentFile.path, content, selectedProvider, selectedModel, 'plan_apply');
      if (!res.ok) throw new Error('Agent request failed');
      const reader = res.body?.getReader(); if (!reader) throw new Error('No stream');
      const dec = new TextDecoder(); let buf = '', plan = '', code = '';
      while (true) {
        const { done, value } = await reader.read(); if (done) break;
        buf += dec.decode(value, { stream: true }); const lines = buf.split('\n'); buf = lines.pop() || '';
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          const p = JSON.parse(line.slice(6)) as AgentEvent;
          if (p.error || p.phase === 'error') throw new Error(p.error ?? 'Agent failed');
          if (p.phase === 'plan' && p.content) { setAgentPhase('planning'); plan += p.content; setAgentPlan(plan); }
          if (p.phase === 'apply' && p.content) { setAgentPhase('generating'); code += p.content; }
          if (p.phase === 'done') { setAgentPlan(p.plan ?? plan); setAgentProposal(p.code ?? code); setAgentPhase('review'); setShowDiff(true); }
        }
      }
    } catch (err) { setAgentError(err instanceof Error ? err.message : 'Agent failed'); setAgentPhase('idle'); }
    finally { setAgentProcessing(false); }
  };

  const acceptChanges = async () => {
    setContent(agentProposal);
    setCurrentFile((prev) => (prev ? { ...prev, content: agentProposal } : prev));
    if (currentFile) setTabContents((prev) => ({ ...prev, [currentFile.id]: agentProposal }));
    setShowDiff(false); setAgentPhase('idle');
    if (projectId && currentFile) {
      try {
        await fileService.update(projectId, currentFile.path, agentProposal);
        setFiles((prev) => prev.map((f) => (f.id === currentFile.id ? { ...f, content: agentProposal } : f)));
        setLastSaveTime(new Date());
        setStatusMessage('Changes accepted and saved');
      } catch { setStatusMessage('Accepted but save failed'); }
    }
  };

  const rejectChanges = () => { setShowDiff(false); setAgentProposal(''); setAgentPhase('idle'); setStatusMessage('Proposal discarded'); };

  // ─── Multi-File Agent Functions ──────────────────────────
  const runMultiFilePlanAndApply = async () => {
    if (!projectId || !agentInstruction.trim()) return;
    setMultiFileProcessing(true); setMultiFileError(''); setMultiFilePlan(''); setMultiFileOps([]);
    setMultiFileStream(''); setMultiFilePhase('planning'); setMultiFileAccepted(new Set());
    try {
      const res = await agentService.multiFix(projectId, agentInstruction, selectedProvider, selectedModel, 'plan_apply');
      if (!res.ok) throw new Error('Multi-file agent request failed');
      const reader = res.body?.getReader(); if (!reader) throw new Error('No stream');
      const dec = new TextDecoder(); let buf = '', plan = '', stream = '';
      while (true) {
        const { done, value } = await reader.read(); if (done) break;
        buf += dec.decode(value, { stream: true }); const lines = buf.split('\n'); buf = lines.pop() || '';
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          try {
            const p = JSON.parse(line.slice(6)) as MultiFileEvent;
            if (p.error || p.phase === 'error') throw new Error(p.error ?? 'Multi-file agent failed');
            if (p.phase === 'plan' && p.content) { plan += p.content; setMultiFilePlan(plan); setMultiFilePhase('planning'); }
            if (p.phase === 'apply_start') { setMultiFilePhase('generating'); }
            if (p.phase === 'apply_stream' && p.content) { stream += p.content; setMultiFileStream(stream); }
            if (p.phase === 'files' && p.files) {
              setMultiFileOps(p.files);
              setMultiFileAccepted(new Set(p.files.map((_, i) => i)));
            }
            if (p.phase === 'done') {
              if (p.plan) setMultiFilePlan(p.plan);
              if (p.files) {
                setMultiFileOps(p.files);
                setMultiFileAccepted(new Set(p.files.map((_, i) => i)));
              }
              setMultiFilePhase('review');
            }
          } catch (e) { if (e instanceof Error && e.message !== 'Multi-file agent failed') { /* skip malformed */ } else throw e; }
        }
      }
    } catch (err) { setMultiFileError(err instanceof Error ? err.message : 'Multi-file agent failed'); setMultiFilePhase('idle'); }
    finally { setMultiFileProcessing(false); }
  };

  const toggleMultiFileOp = (index: number) => {
    setMultiFileAccepted((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index); else next.add(index);
      return next;
    });
  };

  const acceptMultiFileChanges = async () => {
    if (!projectId) return;
    const selected = multiFileOps.filter((_, i) => multiFileAccepted.has(i));
    if (selected.length === 0) { setStatusMessage('No files selected'); return; }
    setMultiFileProcessing(true);
    try {
      await agentService.multiApply(projectId, selected);
      await loadFiles();
      setMultiFilePhase('idle'); setMultiFileOps([]); setMultiFilePlan(''); setMultiFileStream('');
      setStatusMessage(`Applied ${selected.length} file operation(s)`);
    } catch (err) { setMultiFileError(err instanceof Error ? err.message : 'Failed to apply'); }
    finally { setMultiFileProcessing(false); }
  };

  const rejectMultiFileChanges = () => {
    setMultiFilePhase('idle'); setMultiFileOps([]); setMultiFilePlan(''); setMultiFileStream('');
    setMultiFileError(''); setStatusMessage('Multi-file changes discarded');
  };

  // ─── Code Review Functions ───────────────────────────────
  const runCodeReview = async () => {
    if (!projectId || !currentFile) return;
    setReviewProcessing(true); setReviewError(''); setReviewIssues([]); setReviewStream(''); setShowReviewPanel(true);
    try {
      const res = await agentService.reviewCode(projectId, currentFile.path, content, selectedProvider, selectedModel);
      if (!res.ok) throw new Error('Review request failed');
      const reader = res.body?.getReader(); if (!reader) throw new Error('No stream');
      const dec = new TextDecoder(); let buf = '', acc = '';
      while (true) {
        const { done, value } = await reader.read(); if (done) break;
        buf += dec.decode(value, { stream: true }); const lines = buf.split('\n'); buf = lines.pop() || '';
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          try {
            const p = JSON.parse(line.slice(6)) as ReviewEvent;
            if (p.error || p.phase === 'error') throw new Error(p.error ?? 'Review failed');
            if (p.phase === 'reviewing' && p.content) { acc += p.content; setReviewStream(acc); }
            if (p.phase === 'done') { setReviewIssues(p.issues ?? []); }
          } catch (e) { if (e instanceof Error && e.message !== 'Review failed') { /* skip */ } else throw e; }
        }
      }
    } catch (err) { setReviewError(err instanceof Error ? err.message : 'Review failed'); }
    finally { setReviewProcessing(false); }
  };

  // ─── Prompt Templates Functions ──────────────────────────
  const loadTemplates = async () => {
    try {
      const data = await agentService.getTemplates();
      setPromptTemplates(data.templates ?? []);
    } catch { setStatusMessage('Failed to load templates'); }
  };

  const applyTemplate = (template: PromptTemplate) => {
    if (agentMode) {
      setAgentInstruction(template.prompt);
    } else {
      setChatInput(template.prompt);
      setShowChat(true);
    }
    setShowTemplates(false);
  };

  const filteredTemplates = promptTemplates.filter((t) =>
    !templateFilter || t.name.toLowerCase().includes(templateFilter.toLowerCase())
      || t.category.toLowerCase().includes(templateFilter.toLowerCase())
  );

  const multiFilePhaseSteps = [
    { key: 'planning', label: 'Plan', icon: '📋' },
    { key: 'generating', label: 'Generate', icon: '⚡' },
    { key: 'review', label: 'Review', icon: '✅' },
  ] as const;
  const multiFilePhaseIndex = multiFilePhase === 'planning' ? 0 : multiFilePhase === 'generating' ? 1 : multiFilePhase === 'review' ? 2 : -1;

  const getDiffStats = (a: string, b: string) => {
    const d = Diff.diffLines(a, b); let add = 0, del = 0;
    d.forEach((p) => { if (p.added) add += p.count ?? 0; if (p.removed) del += p.count ?? 0; });
    return { additions: add, deletions: del };
  };

  const agentDiff = useMemo(() => getDiffStats(reviewOriginal, agentProposal), [reviewOriginal, agentProposal]);

  const phaseSteps = [
    { key: 'planning', label: 'Plan', icon: '📋' },
    { key: 'generating', label: 'Generate', icon: '⚡' },
    { key: 'review', label: 'Review', icon: '✅' },
  ] as const;
  const phaseIndex = agentPhase === 'planning' ? 0 : agentPhase === 'generating' ? 1 : agentPhase === 'review' ? 2 : -1;

  const handleEditorMount: OnMount = (editor) => {
    editorRef.current = editor;
    editor.onDidChangeCursorPosition((e) => {
      setCursorLine(e.position.lineNumber);
      setCursorCol(e.position.column);
    });
    // Scroll sync: editor → preview
    editor.onDidScrollChange(() => {
      const scrollTop = editor.getScrollTop();
      const scrollHeight = editor.getScrollHeight();
      const clientHeight = editor.getLayoutInfo().height;
      const maxScroll = scrollHeight - clientHeight;
      if (maxScroll > 0) {
        setPreviewScrollFraction(scrollTop / maxScroll);
      }
    });
  };

  const handleContentChange = (value: string | undefined) => {
    if (showDiff) return;
    const v = value ?? '';
    setContent(v);
    if (currentFile) setTabContents((prev) => ({ ...prev, [currentFile.id]: v }));
  };

  // ─── Render ──────────────────────────────────────────────
  return (
    <div className="h-screen flex flex-col bg-slate-100 dark:bg-slate-900 text-slate-800 dark:text-slate-200 transition-colors">
      {/* Header */}
      <header className="px-5 py-2.5 border-b border-slate-200 dark:border-slate-700 bg-gradient-to-r from-teal-600 via-cyan-600 to-blue-600 dark:from-teal-800 dark:via-cyan-800 dark:to-blue-800 text-white shadow-lg">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button onClick={() => navigate('/')} className="rounded-md border border-white/40 px-3 py-1.5 text-sm hover:bg-white/10 transition">← Back</button>
            <div className="min-w-0">
              <h1 className="font-semibold text-base truncate">{project?.name ?? 'Project Editor'}</h1>
            </div>
          </div>
          <div className="flex gap-2 flex-wrap justify-end">
            <button onClick={() => setShowTemplates((p) => !p)}
              className={`px-3 py-1.5 rounded-md text-sm font-medium transition flex items-center gap-1.5 ${showTemplates ? 'bg-purple-400 text-purple-950 shadow-md' : 'bg-white/15 hover:bg-white/25'}`}>
              📋 Templates
            </button>
            <button onClick={() => setAgentMode((p) => !p)}
              className={`px-3 py-1.5 rounded-md text-sm font-medium transition flex items-center gap-1.5 ${agentMode ? 'bg-emerald-400 text-emerald-950 shadow-md' : 'bg-white/15 hover:bg-white/25'}`}>
              🤖 Agent
            </button>
            <button onClick={() => void runCodeReview()} disabled={!currentFile || reviewProcessing}
              className="px-3 py-1.5 rounded-md text-sm font-medium bg-orange-400 text-slate-900 hover:bg-orange-300 disabled:opacity-50 flex items-center gap-1.5">
              🔍 {reviewProcessing ? 'Reviewing...' : 'Review'}
            </button>
            <button onClick={handleRunCode} disabled={!currentFile || executing}
              className="px-3 py-1.5 rounded-md text-sm font-medium bg-amber-400 text-slate-900 hover:bg-amber-300 disabled:opacity-50">
              ▶ {executing ? 'Running...' : 'Run'}
            </button>
            <button onClick={() => setShowTerminal((p) => !p)} className="px-3 py-1.5 rounded-md text-sm font-medium bg-slate-900/30 hover:bg-slate-900/45">
              {showTerminal ? '✕ Terminal' : '⌨ Terminal'}
            </button>
            <button onClick={() => setShowChat((p) => !p)} className="px-3 py-1.5 rounded-md text-sm font-medium bg-slate-900/30 hover:bg-slate-900/45">
              {showChat ? '✕ Chat' : '💬 Chat'}
            </button>
            <button onClick={handleSave} disabled={!currentFile || saving}
              className="px-3 py-1.5 rounded-md text-sm font-medium bg-white text-slate-800 hover:bg-slate-100 disabled:opacity-50 dark:bg-slate-700 dark:text-slate-200 dark:hover:bg-slate-600">
              {saving ? 'Saving...' : '💾 Save'}
            </button>
            <button onClick={() => { if (projectId && project) void projectService.download(projectId, project.name); }}
              disabled={files.length === 0}
              className="px-3 py-1.5 rounded-md text-sm font-medium bg-white/15 hover:bg-white/25 disabled:opacity-50"
              title="Download project as ZIP">
              📥 ZIP
            </button>
            <button onClick={() => setShowFileSearch(true)}
              className="px-3 py-1.5 rounded-md text-sm font-medium bg-white/15 hover:bg-white/25"
              title="Search files (Ctrl+P)">
              🔍 Search
            </button>
            <button onClick={toggleInlineCompletion}
              className={`px-3 py-1.5 rounded-md text-sm font-medium transition flex items-center gap-1.5 ${inlineCompletionEnabled ? 'bg-violet-400 text-violet-950 shadow-md' : 'bg-white/15 hover:bg-white/25'}`}
              title="Toggle AI autocomplete">
              ✨ {inlineCompletionEnabled ? 'AI On' : 'AI Off'}
            </button>
            {currentFile && isMarkdownFile(currentFile.path) && (
              <button onClick={toggleMarkdownPreview}
                className={`px-3 py-1.5 rounded-md text-sm font-medium transition flex items-center gap-1.5 ${markdownPreviewVisible ? 'bg-blue-400 text-blue-950 shadow-md' : 'bg-white/15 hover:bg-white/25'}`}
                title="Toggle Markdown preview">
                👁 Preview
              </button>
            )}
            <button onClick={toggleTheme} className="px-2 py-1.5 rounded-md text-sm hover:bg-white/15 transition" title="Toggle theme">
              {theme === 'dark' ? '☀️' : '🌙'}
            </button>
          </div>
        </div>
      </header>

      {statusMessage && (
        <div className="px-5 py-1.5 text-xs bg-cyan-50 dark:bg-cyan-900/30 border-b border-cyan-200 dark:border-cyan-800 text-cyan-800 dark:text-cyan-300 flex items-center justify-between">
          <span>{statusMessage}</span>
          <button onClick={() => setStatusMessage('')} className="text-cyan-600 dark:text-cyan-400 hover:text-cyan-800 dark:hover:text-cyan-200">✕</button>
        </div>
      )}

      <div className="flex-1 flex overflow-hidden">
        {/* File Search Modal */}
        <FileSearchModal
          files={files}
          isOpen={showFileSearch}
          onClose={() => setShowFileSearch(false)}
          onSelectFile={(f) => void handleFileClick(f)}
        />

        {/* Prompt Templates Panel */}
        {showTemplates && (
          <div className="absolute top-24 left-1/2 -translate-x-1/2 z-50 w-[600px] max-h-[480px] bg-white dark:bg-slate-800 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-700 overflow-hidden">
            <div className="p-3 border-b border-slate-200 dark:border-slate-700 bg-gradient-to-r from-purple-50 to-indigo-50 dark:from-purple-900/30 dark:to-indigo-900/30">
              <div className="flex items-center justify-between mb-2">
                <h3 className="font-semibold text-slate-700 dark:text-slate-200 text-sm">📋 Prompt Templates</h3>
                <button onClick={() => setShowTemplates(false)} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-sm">✕</button>
              </div>
              <input value={templateFilter} onChange={(e) => setTemplateFilter(e.target.value)}
                placeholder="Search templates..." className="w-full rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 px-3 py-1.5 text-sm focus:border-purple-400 focus:ring-1 focus:ring-purple-400 outline-none" autoFocus />
            </div>
            <div className="overflow-y-auto max-h-[380px] p-2 grid grid-cols-2 gap-2">
              {filteredTemplates.map((t) => (
                <button key={t.id} onClick={() => applyTemplate(t)}
                  className="text-left p-3 rounded-lg border border-slate-100 dark:border-slate-700 hover:border-purple-300 dark:hover:border-purple-600 hover:bg-purple-50 dark:hover:bg-purple-900/30 transition group">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-lg">{t.icon}</span>
                    <span className="text-sm font-medium text-slate-800 dark:text-slate-200 group-hover:text-purple-700 dark:group-hover:text-purple-400">{t.name}</span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">{t.description}</p>
                  <span className="inline-block mt-1.5 px-2 py-0.5 rounded-full text-[9px] font-medium bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-400">{t.category}</span>
                </button>
              ))}
              {filteredTemplates.length === 0 && (
                <p className="col-span-2 text-center text-sm text-slate-400 py-8">No templates match your search</p>
              )}
            </div>
          </div>
        )}
        {/* Folder Tree Sidebar */}
        <aside className="w-64 border-r border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 overflow-y-auto flex flex-col">
          <div className="p-3 border-b border-slate-100 dark:border-slate-700">
            <div className="flex items-center justify-between mb-2">
              <h2 className="font-semibold text-slate-600 dark:text-slate-400 text-[11px] uppercase tracking-wider">Explorer</h2>
              <button onClick={() => setShowNewFile(true)}
                className="h-6 w-6 rounded bg-cyan-600 text-white hover:bg-cyan-700 text-xs flex items-center justify-center" title="New file">+</button>
            </div>
            {showNewFile && (
              <form onSubmit={handleCreateFile} className="rounded-md border border-slate-200 dark:border-slate-600 p-1.5 bg-slate-50 dark:bg-slate-900 space-y-1.5">
                <input value={newFileName} onChange={(e) => setNewFileName(e.target.value)}
                  placeholder="src/main.py" className="w-full rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 px-2 py-1 text-xs" autoFocus required />
                <div className="flex gap-1">
                  <button type="submit" className="px-2 py-0.5 rounded bg-cyan-600 text-white text-[10px]">Create</button>
                  <button type="button" onClick={() => { setShowNewFile(false); setNewFileName(''); }}
                    className="px-2 py-0.5 rounded bg-slate-200 dark:bg-slate-600 text-[10px]">Cancel</button>
                </div>
              </form>
            )}
          </div>
          <div className="flex-1 overflow-y-auto p-2">
            {files.length === 0 ? (
              <p className="text-xs text-slate-400 text-center mt-4">No files yet</p>
            ) : (
              fileTree.map((node) => (
                <FolderTreeNode key={node.path} node={node} currentFileId={currentFile?.id}
                  onFileClick={(f) => void handleFileClick(f)} onDeleteFile={(f) => void handleDeleteFile(f)}
                  expandedFolders={expandedFolders} toggleFolder={toggleFolder} />
              ))
            )}
          </div>
        </aside>

        {/* Main Editor Area */}
        <main className="flex-1 flex flex-col overflow-hidden bg-slate-50 dark:bg-slate-900">
          {/* Agent Mode Panel */}
          {agentMode && (
            <section className="border-b border-slate-200 dark:border-slate-700 bg-gradient-to-r from-slate-50 to-white dark:from-slate-800 dark:to-slate-800 px-4 py-2.5 space-y-2">
              {/* Mode Toggle */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-700 rounded-lg p-0.5">
                  <button onClick={() => setMultiFileMode(false)}
                    className={`px-3 py-1 rounded-md text-[11px] font-medium transition ${!multiFileMode ? 'bg-white dark:bg-slate-600 text-cyan-700 dark:text-cyan-300 shadow-sm' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'}`}>
                    📄 Single File
                  </button>
                  <button onClick={() => setMultiFileMode(true)}
                    className={`px-3 py-1 rounded-md text-[11px] font-medium transition ${multiFileMode ? 'bg-white dark:bg-slate-600 text-cyan-700 dark:text-cyan-300 shadow-sm' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'}`}>
                    📁 Multi-File
                  </button>
                </div>
                <button onClick={() => { setAgentMode(false); setAgentPhase('idle'); setMultiFilePhase('idle'); setShowDiff(false); }}
                  className="rounded-lg bg-slate-200 dark:bg-slate-700 px-2 py-1 text-sm hover:bg-slate-300 dark:hover:bg-slate-600">✕</button>
              </div>

              {/* ── Multi-File Agent Panel ── */}
              {multiFileMode ? (
                <div className="space-y-2">
                  {/* Phase Progress */}
                  <div className="flex items-center gap-1">
                    {multiFilePhaseSteps.map((step, i) => (
                      <div key={step.key} className="flex items-center gap-1">
                        {i > 0 && <div className={`w-6 h-0.5 ${i <= multiFilePhaseIndex ? 'bg-cyan-500' : 'bg-slate-200'}`} />}
                        <div className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium transition-all ${
                          step.key === multiFilePhase ? 'bg-cyan-600 text-white shadow-md scale-105'
                            : i < multiFilePhaseIndex ? 'bg-cyan-100 text-cyan-800' : 'bg-slate-100 text-slate-500'
                        }`}>
                          <span>{step.icon}</span><span>{step.label}</span>
                          {step.key === multiFilePhase && multiFileProcessing && <span className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Instruction Input */}
                  <div className="flex gap-2">
                    <input value={agentInstruction} onChange={(e) => setAgentInstruction(e.target.value)}
                      placeholder="Describe changes across multiple files..."
                      className="flex-1 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 px-3 py-1.5 text-sm focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 outline-none"
                      disabled={multiFileProcessing}
                      onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && agentInstruction.trim()) { e.preventDefault(); void runMultiFilePlanAndApply(); } }} />
                    <button onClick={() => void runMultiFilePlanAndApply()} disabled={multiFileProcessing || !agentInstruction.trim()}
                      className="rounded-lg bg-gradient-to-r from-cyan-600 to-blue-600 px-3 py-1.5 text-white text-sm font-medium hover:from-cyan-700 hover:to-blue-700 disabled:opacity-50 shadow-sm whitespace-nowrap">
                      {multiFileProcessing ? '⏳ Working...' : '🚀 Plan & Apply'}
                    </button>
                  </div>

                  {/* Error */}
                  {multiFileError && <div className="rounded-lg bg-rose-50 dark:bg-rose-900/30 border border-rose-200 dark:border-rose-800 px-3 py-1.5 text-xs text-rose-700 dark:text-rose-300">⚠️ {multiFileError}</div>}

                  {/* Streaming Plan */}
                  {multiFilePlan && (
                    <div className="rounded-lg border border-cyan-200 dark:border-cyan-800 bg-cyan-50/50 dark:bg-cyan-900/20 overflow-hidden">
                      <div className="px-3 py-1 bg-cyan-100/60 dark:bg-cyan-900/40 border-b border-cyan-200 dark:border-cyan-800 flex items-center justify-between">
                        <span className="text-[10px] font-semibold uppercase text-cyan-700 dark:text-cyan-400">📋 Multi-File Plan</span>
                        {multiFilePhase === 'planning' && multiFileProcessing && <span className="text-[10px] text-cyan-600 dark:text-cyan-400 animate-pulse">streaming...</span>}
                      </div>
                      <pre className="text-xs whitespace-pre-wrap text-cyan-900 dark:text-cyan-200 max-h-36 overflow-y-auto p-2.5 leading-relaxed">{multiFilePlan}</pre>
                    </div>
                  )}

                  {/* Streaming Apply Output */}
                  {multiFilePhase === 'generating' && multiFileStream && (
                    <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-900 overflow-hidden">
                      <div className="px-3 py-1 bg-slate-800 border-b border-slate-700 flex items-center justify-between">
                        <span className="text-[10px] font-semibold uppercase text-slate-400">⚡ Generating Files...</span>
                        <span className="text-[10px] text-slate-500 animate-pulse">streaming...</span>
                      </div>
                      <pre className="text-xs whitespace-pre-wrap text-emerald-400 max-h-36 overflow-y-auto p-2.5 leading-relaxed font-mono">{multiFileStream.slice(-2000)}</pre>
                    </div>
                  )}

                  {/* File Operations Review */}
                  {multiFilePhase === 'review' && multiFileOps.length > 0 && (
                    <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 overflow-hidden">
                      <div className="px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">📦 {multiFileOps.length} File Operation{multiFileOps.length > 1 ? 's' : ''}</span>
                        <div className="flex gap-1.5">
                          <button onClick={() => setMultiFileAccepted(new Set(multiFileOps.map((_, i) => i)))}
                            className="px-2 py-0.5 rounded text-[10px] font-medium bg-cyan-100 dark:bg-cyan-900/40 text-cyan-700 dark:text-cyan-400 hover:bg-cyan-200 dark:hover:bg-cyan-900/60">Select All</button>
                          <button onClick={() => setMultiFileAccepted(new Set())}
                            className="px-2 py-0.5 rounded text-[10px] font-medium bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-600">Deselect All</button>
                        </div>
                      </div>
                      <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-700">
                        {multiFileOps.map((op, i) => (
                          <div key={`${op.path}-${i}`} className="px-3 py-2 hover:bg-slate-50 dark:hover:bg-slate-700/50 transition">
                            <div className="flex items-center gap-2">
                              <input type="checkbox" checked={multiFileAccepted.has(i)} onChange={() => toggleMultiFileOp(i)}
                                className="rounded border-slate-300 text-cyan-600 focus:ring-cyan-500" />
                              <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                                op.action === 'create' ? 'bg-emerald-100 text-emerald-700'
                                  : op.action === 'delete' ? 'bg-rose-100 text-rose-700'
                                  : 'bg-amber-100 text-amber-700'
                              }`}>{op.action}</span>
                              <span className="text-xs text-slate-700 dark:text-slate-300 font-mono truncate">{op.path}</span>
                              {op.content && <span className="text-[10px] text-slate-400 dark:text-slate-500 ml-auto">{op.content.split('\n').length} lines</span>}
                            </div>
                            {op.content && op.action !== 'delete' && (
                              <details className="mt-1.5 ml-6">
                                <summary className="text-[10px] text-slate-500 dark:text-slate-400 cursor-pointer hover:text-slate-700 dark:hover:text-slate-200">Preview content</summary>
                                <pre className="mt-1 text-[11px] bg-slate-900 text-emerald-400 rounded p-2 max-h-40 overflow-auto font-mono whitespace-pre-wrap">{op.content}</pre>
                              </details>
                            )}
                          </div>
                        ))}
                      </div>
                      <div className="px-3 py-2 bg-slate-50 dark:bg-slate-800 border-t border-slate-200 dark:border-slate-700 flex items-center justify-between">
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">{multiFileAccepted.size} of {multiFileOps.length} selected</span>
                        <div className="flex gap-2">
                          <button onClick={() => void acceptMultiFileChanges()} disabled={multiFileAccepted.size === 0 || multiFileProcessing}
                            className="rounded bg-emerald-600 text-white px-3 py-1 text-xs font-medium hover:bg-emerald-700 disabled:opacity-50">
                            {multiFileProcessing ? '⏳ Applying...' : `✓ Accept ${multiFileAccepted.size} File${multiFileAccepted.size !== 1 ? 's' : ''}`}
                          </button>
                          <button onClick={rejectMultiFileChanges}
                            className="rounded bg-rose-600 text-white px-3 py-1 text-xs font-medium hover:bg-rose-700">✕ Reject All</button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
              /* ── Single-File Agent Panel (original) ── */
              <div className="space-y-2">
              {!currentFile ? (
                <div className="rounded-lg bg-amber-50 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-800 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
                  📄 Select a file to use single-file agent, or switch to Multi-File mode.
                </div>
              ) : (<>
              <div className="flex items-center gap-1">
                {phaseSteps.map((step, i) => (
                  <div key={step.key} className="flex items-center gap-1">
                    {i > 0 && <div className={`w-6 h-0.5 ${i <= phaseIndex ? 'bg-cyan-500' : 'bg-slate-200'}`} />}
                    <div className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium transition-all ${
                      step.key === agentPhase ? 'bg-cyan-600 text-white shadow-md scale-105'
                        : i < phaseIndex ? 'bg-cyan-100 text-cyan-800' : 'bg-slate-100 text-slate-500'
                    }`}>
                      <span>{step.icon}</span><span>{step.label}</span>
                      {step.key === agentPhase && agentProcessing && <span className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />}
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex gap-2">
                <input value={agentInstruction} onChange={(e) => setAgentInstruction(e.target.value)}
                  placeholder="Describe what you want the agent to do..."
                  className="flex-1 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 px-3 py-1.5 text-sm focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 outline-none"
                  disabled={agentProcessing}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && agentInstruction.trim()) { e.preventDefault(); void runAgentPlanAndGenerate(); } }} />
                <button onClick={() => void runAgentPlanAndGenerate()} disabled={agentProcessing || !agentInstruction.trim()}
                  className="rounded-lg bg-gradient-to-r from-cyan-600 to-blue-600 px-3 py-1.5 text-white text-sm font-medium hover:from-cyan-700 hover:to-blue-700 disabled:opacity-50 shadow-sm whitespace-nowrap">
                  {agentProcessing ? '⏳ Working...' : '🚀 Plan & Apply'}
                </button>
                <div className="flex border border-slate-200 dark:border-slate-600 rounded-lg overflow-hidden">
                  <button onClick={() => void runAgentPlan()} disabled={agentProcessing || !agentInstruction.trim()}
                    className="px-2 py-1.5 text-[11px] font-medium bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 border-r border-slate-200 dark:border-slate-600">Plan</button>
                  <button onClick={() => void runAgentGenerate()} disabled={agentProcessing || !agentPlan.trim()}
                    className="px-2 py-1.5 text-[11px] font-medium bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50">Apply</button>
                </div>
              </div>
              {agentError && <div className="rounded-lg bg-rose-50 dark:bg-rose-900/30 border border-rose-200 dark:border-rose-800 px-3 py-1.5 text-xs text-rose-700 dark:text-rose-300">⚠️ {agentError}</div>}
              {agentPlan && (
                <div className="rounded-lg border border-cyan-200 dark:border-cyan-800 bg-cyan-50/50 dark:bg-cyan-900/20 overflow-hidden">
                  <div className="px-3 py-1 bg-cyan-100/60 dark:bg-cyan-900/40 border-b border-cyan-200 dark:border-cyan-800 flex items-center justify-between">
                    <span className="text-[10px] font-semibold uppercase text-cyan-700 dark:text-cyan-400">📋 Plan</span>
                    {agentPhase === 'planning' && agentProcessing && <span className="text-[10px] text-cyan-600 dark:text-cyan-400 animate-pulse">streaming...</span>}
                  </div>
                  <pre className="text-xs whitespace-pre-wrap text-cyan-900 dark:text-cyan-200 max-h-36 overflow-y-auto p-2.5 leading-relaxed">{agentPlan}</pre>
                </div>
              )}
              </>)}
              </div>
              )}
            </section>
          )}

          {/* Code Review Panel */}
          {showReviewPanel && (
            <section className="border-b border-orange-200 dark:border-orange-800 bg-gradient-to-r from-orange-50 to-amber-50 dark:from-orange-900/20 dark:to-amber-900/20 overflow-hidden">
              <div className="px-4 py-2 flex items-center justify-between border-b border-orange-100 dark:border-orange-800">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-orange-800 dark:text-orange-300">🔍 Code Review</span>
                  {reviewProcessing && <span className="text-[10px] text-orange-600 dark:text-orange-400 animate-pulse">analyzing...</span>}
                  {!reviewProcessing && reviewIssues.length > 0 && (
                    <span className="text-[10px] text-orange-700 dark:text-orange-300 bg-orange-100 dark:bg-orange-900/40 px-2 py-0.5 rounded-full font-medium">
                      {reviewIssues.filter((i) => i.severity === 'critical').length} critical · {reviewIssues.filter((i) => i.severity === 'warning').length} warnings · {reviewIssues.filter((i) => i.severity === 'info').length} info
                    </span>
                  )}
                </div>
                <button onClick={() => setShowReviewPanel(false)} className="text-orange-400 dark:text-orange-500 hover:text-orange-600 dark:hover:text-orange-300 text-sm">✕</button>
              </div>
              {reviewError && <div className="px-4 py-2 text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-900/30">⚠️ {reviewError}</div>}
              {reviewProcessing && reviewStream && (
                <pre className="px-4 py-2 text-xs text-orange-900 dark:text-orange-200 max-h-32 overflow-y-auto whitespace-pre-wrap">{reviewStream}</pre>
              )}
              {!reviewProcessing && reviewIssues.length > 0 && (
                <div className="max-h-52 overflow-y-auto divide-y divide-orange-100 dark:divide-orange-800">
                  {reviewIssues.map((issue, i) => (
                    <div key={i} className="px-4 py-2 hover:bg-orange-50/50 dark:hover:bg-orange-900/20 transition">
                      <div className="flex items-center gap-2 mb-0.5">
                        <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                          issue.severity === 'critical' ? 'bg-rose-100 text-rose-700'
                            : issue.severity === 'warning' ? 'bg-amber-100 text-amber-700'
                            : 'bg-blue-100 text-blue-700'
                        }`}>{issue.severity}</span>
                        <span className="px-1.5 py-0.5 rounded text-[9px] font-medium bg-slate-100 text-slate-600">{issue.category}</span>
                        {issue.line && <span className="text-[10px] text-slate-400">Line {issue.line}</span>}
                      </div>
                      <p className="text-xs text-slate-800 dark:text-slate-200">{issue.message}</p>
                      {issue.suggestion && <p className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-0.5">💡 {issue.suggestion}</p>}
                    </div>
                  ))}
                </div>
              )}
              {!reviewProcessing && reviewIssues.length === 0 && !reviewError && !reviewStream && (
                <div className="px-4 py-4 text-center text-xs text-slate-400">Click "Review" to analyze the current file</div>
              )}
              {!reviewProcessing && reviewIssues.length === 0 && reviewStream && !reviewError && (
                <div className="px-4 py-3 text-center text-xs text-emerald-600">✅ No issues found — code looks clean</div>
              )}
            </section>
          )}

          {/* Diff Review Bar */}
          {showDiff && agentProposal && (
            <section className="border-b border-amber-200 dark:border-amber-800 bg-gradient-to-r from-amber-50 to-orange-50 dark:from-amber-900/20 dark:to-orange-900/20 px-4 py-2 flex items-center justify-between">
              <div className="flex gap-3 text-xs font-medium">
                <span className="text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded">+{agentDiff.additions}</span>
                <span className="text-rose-700 bg-rose-100 px-2 py-0.5 rounded">-{agentDiff.deletions}</span>
              </div>
              <div className="flex gap-2">
                <button onClick={() => void acceptChanges()} className="rounded bg-emerald-600 text-white px-3 py-1 text-xs font-medium hover:bg-emerald-700">✓ Accept & Save</button>
                <button onClick={rejectChanges} className="rounded bg-rose-600 text-white px-3 py-1 text-xs font-medium hover:bg-rose-700">✕ Reject</button>
              </div>
            </section>
          )}

          {/* Tab Bar + Editor */}
          {openTabs.length > 0 ? (
            <>
              {/* Tab Bar */}
              <div className="flex border-b border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 overflow-x-auto">
                {openTabs.map((tab) => {
                  const active = tab.id === currentFile?.id;
                  const dirty = isTabDirty(tab.id);
                  return (
                    <div key={tab.id}
                      className={`group flex items-center gap-1.5 px-3 py-1.5 text-xs border-r border-slate-200 dark:border-slate-700 cursor-pointer shrink-0 ${
                        active ? 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 border-b-2 border-b-cyan-500' : 'bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700'
                      }`}>
                      <button onClick={() => openFileInTab(tab)} className="flex items-center gap-1 truncate max-w-[140px]">
                        <span className="text-[10px]">{getFileIcon(tab.path)}</span>
                        <span className="truncate">{tab.path.split('/').pop()}</span>
                        {dirty && <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" title="Unsaved" />}
                      </button>
                      <button onClick={(e) => { e.stopPropagation(); closeTab(tab.id); }}
                        className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-slate-700 text-[10px] ml-1">✕</button>
                    </div>
                  );
                })}
              </div>

              {/* Monaco Editor + Markdown Preview */}
              <div id="editor-main-area" className="flex-1 min-h-0 flex">
                <div style={{ width: showMdPreview ? `${100 - mdPreviewWidth}%` : '100%' }} className="min-h-0">
                  <Editor
                    height="100%"
                    language={currentFile ? getLanguage(currentFile.path) : 'plaintext'}
                    value={showDiff && agentProposal ? agentProposal : content}
                    onChange={handleContentChange}
                    onMount={handleEditorMount}
                    theme={theme === 'dark' ? 'vs-dark' : 'vs'}
                    options={{
                      minimap: { enabled: false }, fontSize: 14, lineNumbers: 'on',
                      roundedSelection: false, scrollBeyondLastLine: true, automaticLayout: true,
                      tabSize: 2, mouseWheelScrollSensitivity: 1.2,
                      scrollbar: { vertical: 'auto', horizontal: 'auto', verticalScrollbarSize: 10, horizontalScrollbarSize: 10, alwaysConsumeMouseWheel: false },
                    }}
                  />
                </div>
                {showMdPreview && (
                  <>
                    <div
                      className="w-1 cursor-col-resize bg-slate-200 dark:bg-slate-700 hover:bg-cyan-500 dark:hover:bg-cyan-600 transition flex-shrink-0"
                      onMouseDown={() => setIsResizingPreview(true)}
                    />
                    <div style={{ width: `${mdPreviewWidth}%` }} className="min-h-0 border-l border-slate-200 dark:border-slate-700">
                      <MarkdownPreview
                        content={content}
                        theme={theme}
                        visible={true}
                        scrollToFraction={previewScrollFraction}
                        onScroll={(f) => {
                          if (editorRef.current) {
                            const scrollHeight = editorRef.current.getScrollHeight();
                            const clientHeight = editorRef.current.getLayoutInfo().height;
                            const maxScroll = scrollHeight - clientHeight;
                            if (maxScroll > 0) editorRef.current.setScrollTop(f * maxScroll);
                          }
                        }}
                      />
                    </div>
                  </>
                )}
              </div>

              {/* Terminal */}
              {/* XTerm.js Terminal */}
              <XTerminal projectId={projectId ?? ''} visible={showTerminal} />

              {/* Status Bar */}
              <div className="flex items-center justify-between px-3 py-1 bg-slate-800 text-slate-400 text-[11px] border-t border-slate-700">
                <div className="flex items-center gap-4">
                  <span>Ln {cursorLine}, Col {cursorCol}</span>
                  {currentFile && <span>{getLanguage(currentFile.path).toUpperCase()}</span>}
                  {currentFile && <span>{formatBytes(new Blob([content]).size)}</span>}
                  {currentFile && isTabDirty(currentFile.id) && <span className="text-amber-400">● Modified</span>}
                  {completionLoading && <span className="text-violet-400 animate-pulse">✨ AI completing...</span>}
                </div>
                <div className="flex items-center gap-4">
                  {lastSaveTime && <span>Saved {lastSaveTime.toLocaleTimeString()}</span>}
                  <span>UTF-8</span>
                  <span>Spaces: 2</span>
                </div>
              </div>
            </>
          ) : (
            <div className="flex-1 grid place-items-center text-slate-400 dark:text-slate-500">
              <div className="text-center space-y-2">
                <div className="text-4xl">📂</div>
                <p className="text-sm">Select a file from the explorer or create a new one</p>
              </div>
            </div>
          )}
        </main>

        {/* Chat Panel */}
        {showChat && (
          <aside className="bg-white dark:bg-slate-800 border-l border-slate-200 dark:border-slate-700 flex flex-col relative" style={{ width: chatWidth }}>
            <button className="absolute left-0 top-0 bottom-0 w-1 cursor-col-resize hover:bg-cyan-500 z-10"
              onMouseDown={() => setIsResizing(true)} aria-label="Resize chat" />

            <div className="p-3 border-b border-slate-200 dark:border-slate-700 space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold text-slate-700 dark:text-slate-200 text-sm">💬 AI Chat</h2>
                <div className="flex items-center gap-1">
                  <button onClick={handleNewChat} className="px-2 py-1 rounded-md bg-cyan-600 text-white text-[11px] hover:bg-cyan-700 font-medium">+ New</button>
                  <button onClick={() => setShowSessionList((p) => !p)}
                    className="px-2 py-1 rounded-md bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 text-[11px] hover:bg-slate-200 dark:hover:bg-slate-600">
                    {showSessionList ? '▲' : '▼'} ({sessions.length})
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <select value={selectedProvider}
                  onChange={(e) => { setSelectedProvider(e.target.value); setSelectedModel(models[e.target.value][0]); }}
                  className="rounded-md border border-slate-200 dark:border-slate-600 px-2 py-1 text-[11px] bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-200">
                  <option value="openai">OpenAI</option><option value="anthropic">Anthropic</option>
                  <option value="google">Google</option><option value="groq">Groq</option>
                </select>
                <select value={selectedModel} onChange={(e) => setSelectedModel(e.target.value)}
                  className="rounded-md border border-slate-200 dark:border-slate-600 px-2 py-1 text-[11px] bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-200">
                  {models[selectedProvider].map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
              {showSessionList && (
                <div className="max-h-36 overflow-y-auto space-y-0.5 border border-slate-200 dark:border-slate-600 rounded-lg p-1.5 bg-slate-50 dark:bg-slate-900">
                  {sessions.length === 0 ? <p className="text-[11px] text-slate-400 text-center py-2">No sessions</p> : (
                    sessions.map((s) => (
                      <div key={s.id} className={`group flex items-center gap-1 rounded px-2 py-1 text-[11px] cursor-pointer ${
                        s.id === currentSessionId ? 'bg-cyan-100 dark:bg-cyan-900/40 text-cyan-900 dark:text-cyan-300' : 'hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-400'
                      }`}>
                        <button onClick={() => { setCurrentSessionId(s.id); setShowSessionList(false); }} className="flex-1 text-left truncate">{s.title || 'Untitled'}</button>
                        <span className="text-[9px] text-slate-400 shrink-0">{new Date(s.created_at).toLocaleDateString()}</span>
                        <button onClick={(e) => { e.stopPropagation(); void handleDeleteSession(s.id); }}
                          className="opacity-0 group-hover:opacity-100 text-rose-500 hover:text-rose-700 shrink-0">✕</button>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>

            {/* Chat Messages with Markdown */}
            <div id="chat-messages" className="flex-1 overflow-y-auto p-3 space-y-3 bg-slate-50 dark:bg-slate-900">
              {currentSession?.messages.map((message) => (
                <div key={message.id} className={message.role === 'user' ? 'flex justify-end' : 'flex justify-start'}>
                  <div className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-sm shadow-sm ${
                    message.role === 'user'
                      ? 'bg-gradient-to-br from-cyan-600 to-blue-600 text-white'
                      : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200'
                  }`}>
                    {message.role === 'user' ? (
                      <pre className="whitespace-pre-wrap font-sans leading-relaxed">{message.content}</pre>
                    ) : (
                      <ChatMarkdown content={message.content} />
                    )}
                  </div>
                </div>
              ))}

              {streamingContent && (
                <div className="flex justify-start">
                  <div className="max-w-[90%] rounded-2xl px-3.5 py-2.5 text-sm bg-white dark:bg-slate-800 border border-cyan-200 dark:border-cyan-800 text-slate-800 dark:text-slate-200 shadow-sm">
                    <ChatMarkdown content={streamingContent} />
                    <span className="inline-block w-1.5 h-4 bg-cyan-500 animate-pulse ml-0.5 rounded-sm" />
                  </div>
                </div>
              )}

              {sending && !streamingContent && (
                <div className="flex justify-start">
                  <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl px-4 py-3 shadow-sm">
                    <div className="flex gap-1">
                      <span className="w-2 h-2 bg-slate-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                      <span className="w-2 h-2 bg-slate-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                      <span className="w-2 h-2 bg-slate-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                    </div>
                  </div>
                </div>
              )}

              {!currentSession && !streamingContent && !sending && (
                <div className="flex-1 flex items-center justify-center h-full">
                  <div className="text-center space-y-2 text-slate-400">
                    <div className="text-3xl">💬</div>
                    <p className="text-xs">Start a conversation</p>
                  </div>
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            {/* Chat Input */}
            <form onSubmit={handleSendMessage} className="p-3 border-t border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
              <div className="relative">
                <textarea value={chatInput} onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Ask about code, debugging, architecture..."
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 px-3 py-2 pr-16 resize-none text-sm focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 outline-none"
                  rows={2} disabled={sending}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (chatInput.trim() && !sending) handleSendMessage(e); } }} />
                <button type="submit" disabled={sending || !chatInput.trim()}
                  className="absolute right-2 bottom-5 rounded-lg bg-cyan-600 text-white px-3 py-2 text-[11px] font-medium hover:bg-cyan-700 disabled:opacity-40">
                  {sending ? '...' : 'Send ↵'}
                </button>
              </div>
            </form>
          </aside>
        )}
      </div>
    </div>
  );
}
