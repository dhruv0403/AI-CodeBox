import axios from 'axios';

const API_URL = 'http://localhost:8000/api';

const getAuthHeader = () => ({
  headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
});

export const executionService = {
  runCode: async (projectId: string, code: string, language: string, stdin = '') => {
    const { data } = await axios.post(
      `${API_URL}/execution/run`,
      { project_id: projectId, code, language, stdin },
      getAuthHeader()
    );
    return data;
  },

  runTerminal: async (projectId: string, command: string) => {
    const { data } = await axios.post(
      `${API_URL}/execution/terminal`,
      { project_id: projectId, command },
      getAuthHeader()
    );
    return data;
  }
};

export const agentService = {
  fixCode: async (
    projectId: string,
    instruction: string,
    filePath: string,
    fileContent: string,
    provider: string,
    model: string,
    stage: 'plan' | 'apply' | 'plan_apply' = 'plan_apply',
    approvedPlan?: string
  ) => {
    return fetch(`${API_URL}/agent/fix`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${localStorage.getItem('token')}`
      },
      body: JSON.stringify({
        project_id: projectId,
        instruction,
        file_path: filePath,
        file_content: fileContent,
        provider,
        model,
        stage,
        approved_plan: approvedPlan
      })
    });
  },

  multiFix: async (
    projectId: string,
    instruction: string,
    provider: string,
    model: string,
    stage: 'plan' | 'apply' | 'plan_apply' = 'plan_apply',
    approvedPlan?: string
  ) => {
    return fetch(`${API_URL}/agent/multi-fix`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${localStorage.getItem('token')}`
      },
      body: JSON.stringify({
        project_id: projectId,
        instruction,
        provider,
        model,
        stage,
        approved_plan: approvedPlan
      })
    });
  },

  multiApply: async (
    projectId: string,
    operations: Array<{ path: string; action: string; content: string }>
  ) => {
    const { data } = await axios.post(
      `${API_URL}/agent/multi-apply`,
      { project_id: projectId, operations },
      getAuthHeader()
    );
    return data;
  },

  reviewCode: async (
    projectId: string,
    filePath: string,
    fileContent: string,
    provider: string,
    model: string
  ) => {
    return fetch(`${API_URL}/agent/review`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${localStorage.getItem('token')}`
      },
      body: JSON.stringify({
        project_id: projectId,
        file_path: filePath,
        file_content: fileContent,
        provider,
        model
      })
    });
  },

  getTemplates: async () => {
    const { data } = await axios.get(
      `${API_URL}/agent/templates`,
      getAuthHeader()
    );
    return data;
  }
};
