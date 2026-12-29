import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * 本地开发代理插件：
 * 在浏览器运行 `npm run dev` 时，将 `/api-proxy` 请求转发至前端指定的 `x-target-url`，
 * 避免桌面浏览器调试 DeepSeek / 第三方 OpenAI 兼容接口时遇到 CORS 拦截。
 */
function dynamicApiProxyPlugin(): Plugin {
  return {
    name: 'dynamic-api-proxy',
    configureServer(server) {
      server.middlewares.use('/api-proxy', async (req, res) => {
        const targetUrl = req.headers['x-target-url'];
        if (typeof targetUrl !== 'string' || !/^https?:\/\//.test(targetUrl)) {
          res.statusCode = 400;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: 'Missing or invalid x-target-url header' }));
          return;
        }

        try {
          const chunks: Buffer[] = [];
          for await (const chunk of req) {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
          }
          const body = Buffer.concat(chunks);

          const headers: Record<string, string> = {};
          const auth = req.headers['authorization'];
          const contentType = req.headers['content-type'];
          if (typeof auth === 'string') headers['Authorization'] = auth;
          if (typeof contentType === 'string') headers['Content-Type'] = contentType;

          const upstream = await fetch(targetUrl, {
            method: req.method || 'POST',
            headers,
            body: body.length > 0 && req.method !== 'GET' ? body : undefined,
          });

          res.statusCode = upstream.status;
          const respType = upstream.headers.get('content-type');
          if (respType) res.setHeader('Content-Type', respType);
          const text = await upstream.text();
          res.end(text);
        } catch (err) {
          res.statusCode = 502;
          res.setHeader('Content-Type', 'application/json');
          res.end(
            JSON.stringify({
              error: err instanceof Error ? err.message : 'Proxy request failed',
            })
          );
        }
      });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), dynamicApiProxyPlugin()],
  build: {
    target: 'es2020',
    outDir: 'dist',
    chunkSizeWarningLimit: 2000,
  },
  optimizeDeps: {
    exclude: ['pdfjs-dist'],
  },
});
