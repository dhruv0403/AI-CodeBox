const API_URL = 'http://localhost:8000/api';

export interface CompletionRequest {
  projectId: string;
  filePath: string;
  language: string;
  contentBefore: string;
  contentAfter: string;
  provider: string;
  model: string;
}

export const completionService = {
  getCompletion: (request: CompletionRequest, signal: AbortSignal): Promise<Response> => {
    const token = localStorage.getItem('token');
    return fetch(`${API_URL}/agent/complete`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        project_id: request.projectId,
        file_path: request.filePath,
        language: request.language,
        content_before: request.contentBefore,
        content_after: request.contentAfter,
        provider: request.provider,
        model: request.model,
      }),
      signal,
    });
  },
};
