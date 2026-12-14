const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
const TOKEN_KEY = 'rm_access_token';
const SESSION_TAG_KEY = 'rm_chat_session_tag';

export function getToken() {
  return localStorage.getItem(TOKEN_KEY) || '';
}

export function setToken(token) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export function getOrCreateSessionTag() {
  let tag = localStorage.getItem(SESSION_TAG_KEY);
  if (!tag) {
    tag = crypto.randomUUID ? crypto.randomUUID() : `sess-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    localStorage.setItem(SESSION_TAG_KEY, tag);
  }
  return tag;
}

export function resetSessionTag() {
  localStorage.removeItem(SESSION_TAG_KEY);
}

async function request(path, options = {}) {
  const token = getToken();
  const headers = { ...(options.headers || {}) };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (!(options.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  const text = await res.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { detail: text };
  }

  if (!res.ok) {
    const msg = data.detail || data.message || `Request failed (${res.status})`;
    const err = new Error(msg);
    err.status = res.status;
    throw err;
  }
  return data;
}

async function streamSSE(path, options, onEvent) {
  const token = getToken();
  const headers = { ...(options.headers || {}) };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (!(options.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  if (!res.ok) {
    const text = await res.text();
    let msg = `Stream failed (${res.status})`;
    try {
      const parsed = JSON.parse(text);
      msg = parsed.detail || parsed.message || msg;
    } catch {
      if (text) msg = text;
    }
    throw new Error(msg);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split('\n\n');
    buffer = parts.pop() || '';
    for (const part of parts) {
      const line = part
        .split('\n')
        .find((l) => l.startsWith('data: '));
      if (!line) continue;
      try {
        const event = JSON.parse(line.slice(6));
        onEvent(event);
      } catch {
        // Ignore malformed SSE chunk
      }
    }
  }
}

export const api = {
  getHealth: () => request('/api/health'),

  // Auth
  login: (email, password) =>
    request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  signup: (full_name, email, password) =>
    request('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ full_name, email, password }),
    }),
  forgotPassword: (email, new_password) =>
    request('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email, new_password }),
    }),
  getMe: () => request('/api/auth/me'),

  // Research
  runResearch: (topic, model, temperature, onEvent) =>
    streamSSE(
      '/api/research/run',
      {
        method: 'POST',
        body: JSON.stringify({ topic, model, temperature }),
      },
      onEvent
    ),
  getResearchHistory: () => request('/api/research/history'),
  getResearchById: (id) => request(`/api/research/${id}`),
  deleteResearch: (id) =>
    request(`/api/research/${id}`, { method: 'DELETE' }),

  // Documents
  analyzeDocument: (file, question, onEvent) => {
    const form = new FormData();
    form.append('file', file);
    form.append('question', question || '');
    return streamSSE(
      '/api/documents/analyze',
      {
        method: 'POST',
        body: form,
      },
      onEvent
    );
  },
  followupDocument: (doc_id, question, context) =>
    request('/api/documents/followup', {
      method: 'POST',
      body: JSON.stringify({ doc_id, question, context }),
    }),
  getDocumentHistory: () => request('/api/documents/history'),
  getDocumentById: (id) => request(`/api/documents/${id}`),
  deleteDocument: (id) =>
    request(`/api/documents/${id}`, { method: 'DELETE' }),

  // Chat
  getChatHistory: (sessionTag) =>
    request(`/api/chat/history?session_tag=${encodeURIComponent(sessionTag)}`),
  sendChatMessage: (message, session_tag) =>
    request('/api/chat/message', {
      method: 'POST',
      body: JSON.stringify({ message, session_tag }),
    }),
  clearChatHistory: (sessionTag) =>
    request(`/api/chat/history?session_tag=${encodeURIComponent(sessionTag)}`, {
      method: 'DELETE',
    }),
};
