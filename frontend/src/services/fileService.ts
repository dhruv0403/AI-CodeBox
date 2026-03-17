import api from './api';

export const fileService = {
  list: async (projectId: string) => {
    const response = await api.get(`/projects/${projectId}/files`);
    return response.data;
  },

  get: async (projectId: string, path: string) => {
    const response = await api.get(`/projects/${projectId}/files/${encodeURIComponent(path)}`);
    return response.data;
  },

  create: async (projectId: string, path: string, content: string) => {
    const response = await api.post(`/projects/${projectId}/files`, { path, content });
    return response.data;
  },

  update: async (projectId: string, path: string, content: string) => {
    const response = await api.put(`/projects/${projectId}/files/${encodeURIComponent(path)}`, { content });
    return response.data;
  },

  delete: async (projectId: string, path: string) => {
    const response = await api.delete(`/projects/${projectId}/files/${encodeURIComponent(path)}`);
    return response.data;
  },
};
