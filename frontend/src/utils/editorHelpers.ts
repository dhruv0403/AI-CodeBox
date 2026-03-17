export function isMarkdownFile(path: string): boolean {
  const lower = path.toLowerCase();
  return lower.endsWith('.md') || lower.endsWith('.markdown');
}

export function extractContext(
  content: string,
  cursorLine: number
): { contentBefore: string; contentAfter: string } {
  const lines = content.split('\n');
  const clampedLine = Math.max(0, Math.min(cursorLine, lines.length - 1));
  const beforeStart = Math.max(0, clampedLine - 20);
  const afterEnd = Math.min(lines.length, clampedLine + 1 + 10);

  const contentBefore = lines.slice(beforeStart, clampedLine + 1).join('\n');
  const contentAfter = lines.slice(clampedLine + 1, afterEnd).join('\n');

  return { contentBefore, contentAfter };
}

export function truncateSuggestion(text: string, maxLines = 10): string {
  const lines = text.split('\n');
  if (lines.length <= maxLines) return text;
  return lines.slice(0, maxLines).join('\n');
}
