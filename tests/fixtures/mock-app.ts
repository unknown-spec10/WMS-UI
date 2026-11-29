import path from 'node:path';
import type { Page } from '@playwright/test';
import react from '@vitejs/plugin-react';
import { build } from 'vite';

const repoRoot = path.resolve(__dirname, '..', '..');
const appOrigin = 'http://wms.test';
const apiOrigin = 'http://api.test';

interface ServedFile {
  body: Buffer;
  contentType: string;
}

let appFilesPromise: Promise<Map<string, ServedFile>> | null = null;

function contentType(fileName: string): string {
  if (fileName.endsWith('.html')) return 'text/html; charset=utf-8';
  if (fileName.endsWith('.js')) return 'application/javascript; charset=utf-8';
  if (fileName.endsWith('.css')) return 'text/css; charset=utf-8';
  return 'application/octet-stream';
}

/** Bundle the real UI in memory; no dev server or external network is used. */
function getAppFiles(): Promise<Map<string, ServedFile>> {
  if (!appFilesPromise) {
    appFilesPromise = (async () => {
      const result = await build({
        configFile: false,
        root: repoRoot,
        base: '/',
        publicDir: false,
        plugins: [react()],
        define: {
          __API_BASE_URL__: JSON.stringify(apiOrigin),
        },
        build: {
          write: false,
          minify: false,
          cssCodeSplit: false,
          reportCompressedSize: false,
          rollupOptions: {
            output: { inlineDynamicImports: true },
          },
        },
        logLevel: 'silent',
      });

      const outputs = Array.isArray(result) ? result : [result];
      const files = new Map<string, ServedFile>();
      for (const output of outputs) {
        if (!('output' in output)) continue;
        for (const file of output.output) {
          const source = 'source' in file ? file.source : file.code;
          files.set(`/${file.fileName}`, {
            body: Buffer.from(source),
            contentType: contentType(file.fileName),
          });
        }
      }
      if (!files.has('/index.html')) {
        throw new Error('The in-memory UI build did not produce index.html.');
      }
      return files;
    })();
  }
  return appFilesPromise;
}

export async function installMockApp(page: Page): Promise<void> {
  // Register the fallback first so test-specific routes installed afterwards
  // take precedence and can call route.fallback() for unrelated endpoints.
  await page.route(`${apiOrigin}/api/**`, async (route) => {
    await route.fulfill({
      status: 504,
      json: { detail: 'No mock was configured for this API request.' },
    });
  });

  const files = await getAppFiles();
  await page.route(`${appOrigin}/**`, async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    const file = files.get(pathname) ?? files.get('/index.html')!;
    await route.fulfill({
      status: 200,
      contentType: file.contentType,
      body: file.body,
    });
  });
}

export function appUrl(pathname: string): string {
  return `${appOrigin}${pathname}`;
}

export async function seedSession(
  page: Page,
  user: { id: number; username: string; role: 'ADMIN' | 'AUDITOR' | 'TECHNICIAN' },
): Promise<void> {
  await page.addInitScript(
    ({ nextUser }) => {
      if (sessionStorage.getItem('wms.test.session-seeded')) return;
      localStorage.clear();
      localStorage.setItem('wms.access', 'synthetic-access-token');
      localStorage.setItem('wms.refresh', 'synthetic-refresh-token');
      localStorage.setItem('wms.user', JSON.stringify(nextUser));
      sessionStorage.setItem('wms.test.session-seeded', 'true');
    },
    { nextUser: user },
  );
}
