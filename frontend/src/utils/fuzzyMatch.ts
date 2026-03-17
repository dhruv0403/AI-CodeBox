export interface FileItem {
  id: string;
  path: string;
  content: string;
}

export interface FuzzyMatchResult {
  file: FileItem;
  score: number;
  matchedIndices: number[];
}

export function fuzzyMatch(query: string, files: FileItem[]): FuzzyMatchResult[] {
  if (!query) return files.map((f) => ({ file: f, score: 0, matchedIndices: [] }));

  const lowerQuery = query.toLowerCase();
  const results: FuzzyMatchResult[] = [];

  for (const file of files) {
    const lowerPath = file.path.toLowerCase();
    const matched = matchChars(lowerQuery, lowerPath);
    if (!matched) continue;

    const { indices, score } = matched;

    // Boost filename matches 2x
    const lastSlash = file.path.lastIndexOf('/');
    const filenameStart = lastSlash + 1;
    const filenameMatchCount = indices.filter((i) => i >= filenameStart).length;
    const dirMatchCount = indices.length - filenameMatchCount;
    const boostedScore = score + filenameMatchCount * 2 + dirMatchCount;

    results.push({ file, score: boostedScore, matchedIndices: indices });
  }

  results.sort((a, b) => b.score - a.score);
  return results;
}

function matchChars(
  query: string,
  target: string
): { indices: number[]; score: number } | null {
  const indices: number[] = [];
  let score = 0;
  let qi = 0;
  let lastMatchIndex = -2;

  for (let ti = 0; ti < target.length && qi < query.length; ti++) {
    if (target[ti] === query[qi]) {
      indices.push(ti);

      // Consecutive match bonus
      if (ti === lastMatchIndex + 1) score += 3;

      // Word boundary bonus (after /, ., -, _)
      if (ti === 0 || '/.-_'.includes(target[ti - 1])) score += 2;

      score += 1;
      lastMatchIndex = ti;
      qi++;
    }
  }

  if (qi < query.length) return null;
  return { indices, score };
}
