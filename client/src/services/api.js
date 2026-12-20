const API_BASE = '/api';
let csrfToken = '';

export async function bootstrapCsrf() {
  const result = await apiRequest('/auth/csrf');
  csrfToken = result.csrfToken;
  return result.csrfToken;
}

export function setCsrfToken(token) {
  csrfToken = token || '';
}

export async function apiRequest(path, options = {}) {
  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers: {
        ...(options.body ? { 'content-type': 'application/json' } : {}),
        ...(['POST', 'PUT', 'PATCH', 'DELETE'].includes((options.method || 'GET').toUpperCase()) && csrfToken
          ? { 'x-csrf-token': csrfToken }
          : {}),
        ...options.headers
      },
      credentials: 'include'
    });
  } catch {
    throw new Error('Cannot reach the LabRescue API. Check that the backend is running.');
  }

  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(body.message || `Request failed with status ${response.status}.`);
  }
  return body;
}

export function getHealth() {
  return fetch(`${API_BASE}/health`)
    .then(async (response) => ({
      ...(await response.json()),
      httpOk: response.ok
    }))
    .catch(() => ({ status: 'unavailable', database: 'disconnected', httpOk: false }));
}

export function queryString(values) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== '' && value !== undefined && value !== null) {
      params.set(key, String(value));
    }
  }
  const query = params.toString();
  return query ? `?${query}` : '';
}
