import api from './api';

export const chatService = {
  async listSessions(projectId: string) {
    const response = await api.get(`/projects/${projectId}/chat/sessions`);
    return response.data;
  },

  async sendMessage(projectId: string, content: string, sessionId?: string) {
    const response = await api.post(`/projects/${projectId}/chat/message`, {
      content,
      session_id: sessionId
    });
    return response.data;
  },

  async deleteSession(projectId: string, sessionId: string) {
    await api.delete(`/projects/${projectId}/chat/sessions/${sessionId}`);
  }
};
