import axios from 'axios';

const API_BASE = import.meta.env.VITE_API_URL || '/api';

export const api = axios.create({
  baseURL: API_BASE,
  withCredentials: true,
  timeout: 60000,
});

export const extractErrorMessage = (error, fallback = 'Something went wrong. Please try again.') => {
  if (!error) return fallback;
  if (error.code === 'ERR_NETWORK' || error.message === 'Network Error') {
    return 'Unable to reach the Nexora AI server. Please check your internet connection or ensure the backend is running.';
  }
  return error?.response?.data?.message || error?.message || fallback;
};

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const formatted = extractErrorMessage(error);
    error.friendlyMessage = formatted;
    return Promise.reject(error);
  }
);

export const streamChatSSE = async ({
  conversationId,
  message,
  moduleType = 'general',
  onMeta,
  onToken,
  onDone,
  onError,
  signal,
}) => {
  const response = await fetch(`${API_BASE}/chat/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ conversationId, message, moduleType }),
    signal,
  });

  if (!response.ok) {
    let errMsg = `Request failed (${response.status})`;
    try {
      const json = await response.json();
      errMsg = json.message || errMsg;
    } catch {
      // ignore non-json
    }
    throw new Error(errMsg);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  const processBuffer = async (chunkText) => {
    buffer += chunkText.replace(/\r\n/g, '\n');
    const blocks = buffer.split('\n\n');
    buffer = blocks.pop() || '';

    for (const block of blocks) {
      const lines = block.split('\n');
      let eventName = 'message';
      let dataStr = '';

      for (const line of lines) {
        if (line.startsWith('event:')) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          dataStr += line.slice(5).trim();
        }
      }

      if (!dataStr) continue;
      let parsed = null;
      try {
        parsed = JSON.parse(dataStr);
      } catch {
        continue;
      }

      if (eventName === 'meta' && onMeta) await onMeta(parsed);
      else if (eventName === 'token' && onToken) onToken(parsed.token || '');
      else if (eventName === 'done' && onDone) await onDone(parsed);
      else if (eventName === 'error' && onError) onError(new Error(parsed.message || 'Streaming error'));
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) {
      await processBuffer('\n\n');
      break;
    }
    await processBuffer(decoder.decode(value, { stream: true }));
  }
};
