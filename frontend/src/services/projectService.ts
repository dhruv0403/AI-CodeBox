import api from './api';

export const projectService = {
  list: async () => {
    const response = await api.get('/projects');
    return response.data;
  },

  create: async (name: string, description?: string) => {
    const response = await api.post('/projects', { name, description });
    return response.data;
  },

  get: async (id: string) => {
    const response = await api.get(`/projects/${id}`);
    return response.data;
  },

  update: async (id: string, name: string, description?: string) => {
    const response = await api.put(`/projects/${id}`, { name, description });
    return response.data;
  },

  delete: async (id: string) => {
    const response = await api.delete(`/projects/${id}`);
    return response.data;
  },

  download: async (id: string, projectName: string) => {
    const response = await api.get(`/projects/${id}/download`, {
      responseType: 'blob',
    });
    const url = window.URL.createObjectURL(new Blob([response.data]));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${projectName}.zip`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  },
};
