import { Capacitor, CapacitorHttp } from '@capacitor/core';

export interface HttpPostOptions {
  url: string;
  headers: Record<string, string>;
  body: string;
  timeoutMs: number;
}

export interface HttpResponse {
  status: number;
  text: string;
}

/**
 * 跨平台 HTTP POST：
 * 1. Android / iOS Capacitor 原生环境 -> 使用 CapacitorHttp 直接发起原生请求，无 WebView CORS 阻碍。
 * 2. 桌面浏览器 `npm run dev` 开发环境 -> 走 Vite 本地 `/api-proxy` 中间件转发。
 * 3. 其他普通网页环境 -> 直接使用标准 fetch。
 */
export async function postJsonCompat(options: HttpPostOptions): Promise<HttpResponse> {
  const { url, headers, body, timeoutMs } = options;

  if (Capacitor.isNativePlatform()) {
    const res = await CapacitorHttp.request({
      url,
      method: 'POST',
      headers,
      data: JSON.parse(body),
      connectTimeout: Math.min(timeoutMs, 30000),
      readTimeout: timeoutMs,
      responseType: 'text',
    });

    const text =
      typeof res.data === 'string' ? res.data : res.data != null ? JSON.stringify(res.data) : '';
    return {
      status: res.status,
      text,
    };
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const useDevProxy = import.meta.env.DEV;
    const fetchUrl = useDevProxy ? '/api-proxy' : url;
    const fetchHeaders: Record<string, string> = useDevProxy
      ? { ...headers, 'x-target-url': url }
      : headers;

    const resp = await fetch(fetchUrl, {
      method: 'POST',
      headers: fetchHeaders,
      body,
      signal: controller.signal,
    });
    const text = await resp.text();
    return {
      status: resp.status,
      text,
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error(`请求超时（>${Math.round(timeoutMs / 1000)} 秒）`);
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
  }
}
