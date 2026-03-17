import { useEffect, useRef, useCallback, useState } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { WebLinksAddon } from '@xterm/addon-web-links';
import '@xterm/xterm/css/xterm.css';

interface XTerminalProps {
  projectId: string;
  onRunCode?: () => void;
  visible: boolean;
  height?: number;
  onResize?: (height: number) => void;
}

const TERMINAL_THEME = {
  background: '#0f172a',
  foreground: '#e2e8f0',
  cursor: '#22d3ee',
  cursorAccent: '#0f172a',
  selectionBackground: '#334155',
  selectionForeground: '#f8fafc',
  black: '#1e293b',
  red: '#f87171',
  green: '#4ade80',
  yellow: '#facc15',
  blue: '#60a5fa',
  magenta: '#c084fc',
  cyan: '#22d3ee',
  white: '#e2e8f0',
  brightBlack: '#475569',
  brightRed: '#fca5a5',
  brightGreen: '#86efac',
  brightYellow: '#fde047',
  brightBlue: '#93c5fd',
  brightMagenta: '#d8b4fe',
  brightCyan: '#67e8f9',
  brightWhite: '#f8fafc',
};

export default function XTerminal({ projectId, visible, height = 220, onResize }: XTerminalProps) {
  const termRef = useRef<HTMLDivElement>(null);
  const xtermRef = useRef<Terminal | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const inputBuffer = useRef('');
  const [isResizing, setIsResizing] = useState(false);
  const [termHeight, setTermHeight] = useState(height);
  const resizeStartY = useRef(0);
  const resizeStartH = useRef(0);

  const writePrompt = useCallback(() => {
    xtermRef.current?.write('\r\n\x1b[36m$\x1b[0m ');
  }, []);

  const writeLine = useCallback((text: string, color?: string) => {
    const term = xtermRef.current;
    if (!term) return;
    const lines = text.split('\n');
    for (const line of lines) {
      if (color) {
        term.write(`\r\n${color}${line}\x1b[0m`);
      } else {
        term.write(`\r\n${line}`);
      }
    }
  }, []);

  const executeCommand = useCallback(async (command: string) => {
    const term = xtermRef.current;
    if (!term || !command.trim()) {
      writePrompt();
      return;
    }

    const cmd = command.trim();

    // Built-in commands
    if (cmd === 'clear') {
      term.clear();
      term.write('\x1b[2J\x1b[H');
      writePrompt();
      return;
    }

    if (cmd === 'help') {
      writeLine('\x1b[1;36m  AI CodeBox Terminal\x1b[0m');
      writeLine('  ─────────────────────────────');
      writeLine('  \x1b[33mclear\x1b[0m       Clear terminal');
      writeLine('  \x1b[33mhelp\x1b[0m        Show this help');
      writeLine('  \x1b[33m<command>\x1b[0m   Run shell command');
      writePrompt();
      return;
    }

    try {
      term.write('\r\n\x1b[2m⏳ running...\x1b[0m');
      const token = localStorage.getItem('token');
      const res = await fetch('http://localhost:8000/api/execution/terminal', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ project_id: projectId, command: cmd }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: 'Request failed' }));
        writeLine(`Error: ${err.detail || res.statusText}`, '\x1b[31m');
      } else {
        const data = await res.json();
        // Move cursor up to overwrite "running..." line
        term.write('\x1b[1A\x1b[2K');
        if (data.output) {
          const output = data.output.replace(/\r?\n$/, '');
          writeLine(output);
        }
        if (data.exit_code !== undefined && data.exit_code !== 0) {
          writeLine(`exit code: ${data.exit_code}`, '\x1b[33m');
        }
      }
    } catch (err) {
      writeLine(`Error: ${err instanceof Error ? err.message : 'Unknown error'}`, '\x1b[31m');
    }
    writePrompt();
  }, [projectId, writeLine, writePrompt]);

  // Initialize terminal
  useEffect(() => {
    if (!termRef.current || xtermRef.current) return;

    const term = new Terminal({
      theme: TERMINAL_THEME,
      fontFamily: '"JetBrains Mono", "Fira Code", "Cascadia Code", Menlo, monospace',
      fontSize: 13,
      lineHeight: 1.4,
      cursorBlink: true,
      cursorStyle: 'bar',
      scrollback: 1000,
      allowProposedApi: true,
    });

    const fitAddon = new FitAddon();
    const webLinksAddon = new WebLinksAddon();

    term.loadAddon(fitAddon);
    term.loadAddon(webLinksAddon);
    term.open(termRef.current);

    // Fit after a small delay to ensure container is sized
    requestAnimationFrame(() => {
      try { fitAddon.fit(); } catch { /* ignore */ }
    });

    // Welcome message
    term.write('\x1b[1;36m  ╔══════════════════════════════╗\x1b[0m\r\n');
    term.write('\x1b[1;36m  ║   \x1b[1;37mAI CodeBox Terminal v1.0\x1b[1;36m    ║\x1b[0m\r\n');
    term.write('\x1b[1;36m  ╚══════════════════════════════╝\x1b[0m\r\n');
    term.write('\x1b[2m  Type "help" for commands\x1b[0m');
    term.write('\r\n\x1b[36m$\x1b[0m ');

    // Handle keyboard input
    term.onData((data) => {
      const code = data.charCodeAt(0);

      if (code === 13) {
        // Enter
        const cmd = inputBuffer.current;
        inputBuffer.current = '';
        void executeCommand(cmd);
      } else if (code === 127 || code === 8) {
        // Backspace
        if (inputBuffer.current.length > 0) {
          inputBuffer.current = inputBuffer.current.slice(0, -1);
          term.write('\b \b');
        }
      } else if (code === 3) {
        // Ctrl+C
        inputBuffer.current = '';
        term.write('^C');
        term.write('\r\n\x1b[36m$\x1b[0m ');
      } else if (code === 12) {
        // Ctrl+L (clear)
        inputBuffer.current = '';
        term.clear();
        term.write('\x1b[2J\x1b[H');
        term.write('\x1b[36m$\x1b[0m ');
      } else if (data >= ' ') {
        // Printable characters
        inputBuffer.current += data;
        term.write(data);
      }
    });

    xtermRef.current = term;
    fitAddonRef.current = fitAddon;

    return () => {
      term.dispose();
      xtermRef.current = null;
      fitAddonRef.current = null;
    };
  }, [executeCommand, writePrompt]);

  // Re-fit on visibility or height change
  useEffect(() => {
    if (visible && fitAddonRef.current) {
      requestAnimationFrame(() => {
        try { fitAddonRef.current?.fit(); } catch { /* ignore */ }
      });
    }
  }, [visible, termHeight]);

  // Window resize handler
  useEffect(() => {
    const handleResize = () => {
      if (visible && fitAddonRef.current) {
        try { fitAddonRef.current.fit(); } catch { /* ignore */ }
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [visible]);

  // Drag-to-resize
  useEffect(() => {
    if (!isResizing) return;
    const onMouseMove = (e: MouseEvent) => {
      const delta = resizeStartY.current - e.clientY;
      const newH = Math.max(120, Math.min(500, resizeStartH.current + delta));
      setTermHeight(newH);
      onResize?.(newH);
    };
    const onMouseUp = () => setIsResizing(false);
    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
    return () => {
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
    };
  }, [isResizing, onResize]);

  const startResize = (e: React.MouseEvent) => {
    resizeStartY.current = e.clientY;
    resizeStartH.current = termHeight;
    setIsResizing(true);
  };

  // Public method to write output from code execution
  const writeOutput = useCallback((stdout: string, stderr: string, exitCode: number, filePath: string) => {
    const term = xtermRef.current;
    if (!term) return;
    writeLine(`\x1b[1;36m▶ Running ${filePath}\x1b[0m`);
    if (stdout) writeLine(stdout);
    if (stderr) writeLine(stderr, '\x1b[31m');
    writeLine(`\x1b[2mexit: ${exitCode}\x1b[0m`);
    writePrompt();
  }, [writeLine, writePrompt]);

  // Expose writeOutput via ref-like pattern
  useEffect(() => {
    (window as any).__xtermWriteOutput = writeOutput;
    return () => { delete (window as any).__xtermWriteOutput; };
  }, [writeOutput]);

  if (!visible) return null;

  return (
    <div className="flex flex-col border-t border-slate-700" style={{ height: termHeight }}>
      {/* Resize handle */}
      <div
        className="h-1 cursor-row-resize bg-slate-800 hover:bg-cyan-600 transition-colors flex-shrink-0"
        onMouseDown={startResize}
      />
      {/* Toolbar */}
      <div className="flex items-center justify-between px-3 py-1 bg-slate-900 border-b border-slate-800 flex-shrink-0">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-semibold text-slate-400">⌨ TERMINAL</span>
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={() => {
              const term = xtermRef.current;
              if (term) {
                inputBuffer.current = '';
                term.clear();
                term.write('\x1b[2J\x1b[H\x1b[36m$\x1b[0m ');
              }
            }}
            className="px-2 py-0.5 rounded text-[10px] text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition"
            title="Clear terminal"
          >
            🗑 Clear
          </button>
        </div>
      </div>
      {/* Terminal container */}
      <div ref={termRef} className="flex-1 min-h-0 px-1" />
    </div>
  );
}
