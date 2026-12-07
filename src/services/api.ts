// Session token kept strictly in JS memory (never localStorage) alongside HttpOnly cookie
let memoryUserToken: string | null = null;
let memoryAdminToken: string | null = null;

export class ApiError extends Error {
  errorCode?: string;
  status: number;

  constructor(message: string, status: number, errorCode?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.errorCode = errorCode;
  }
}

export function setMemoryTokens(userToken?: string | null, adminToken?: string | null) {
  if (userToken !== undefined) memoryUserToken = userToken;
  if (adminToken !== undefined) memoryAdminToken = adminToken;
}

export function getMemoryUserToken(): string | null {
  return memoryUserToken;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (memoryUserToken) {
    headers.set('Authorization', `Bearer ${memoryUserToken}`);
  }
  if (memoryAdminToken) {
    headers.set('X-Admin-Token', memoryAdminToken);
  }

  const res = await fetch(path, {
    ...options,
    headers,
    credentials: 'include',
  });

  const data = (await res.json().catch(() => ({}))) as T & {
    error?: string;
    errorCode?: string;
  };
  if (!res.ok) {
    throw new ApiError(
      data.error || `HTTP ${res.status}`,
      res.status,
      data.errorCode
    );
  }
  return data;
}
