import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test } from '@playwright/test';
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript';

const repoRoot = path.resolve(__dirname, '..');
const helpersPath = path.join(repoRoot, 'tests', 'helpers.ts');
const viteNodeEntry = path.join(repoRoot, 'node_modules', 'vite', 'dist', 'node', 'index.js');
const viteConfigPath = path.join(repoRoot, 'vite.config.ts');
const playwrightConfigPath = path.join(repoRoot, 'playwright.config.ts');
const startEnvHelperPath = path.join(repoRoot, 'scripts', 'dev-env.mjs');

function tempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), prefix));
}

function cleanEnv(): NodeJS.ProcessEnv {
  const env = { ...process.env };
  for (const name of [
    'VITE_API_BASE_URL',
    'REACT_APP_API_BASE_URL',
    'API_BASE_URL',
    'UI_BASE_URL',
    'BASE_URL',
    'PLAYWRIGHT_JSON_OUTPUT_FILE',
    'EVAL_ADMIN_USERNAME',
    'EVAL_ADMIN_PASSWORD',
    'EVAL_AUDITOR_USERNAME',
    'EVAL_AUDITOR_PASSWORD',
    'EVAL_TECHNICIAN_USERNAME',
    'EVAL_TECHNICIAN_PASSWORD',
    'HOST',
    'PORT',
    'NODE_ENV',
  ]) {
    delete env[name];
  }
  return env;
}

function loadConfig(
  configPath: string,
  cwd: string,
  env: NodeJS.ProcessEnv,
): { define?: Record<string, unknown>; reporter?: unknown; use?: { baseURL?: string } } {
  const script = `
    import { loadConfigFromFile } from ${JSON.stringify(pathToFileURL(viteNodeEntry).href)};
    const loaded = await loadConfigFromFile(
      { command: 'serve', mode: 'development' },
      ${JSON.stringify(configPath)},
      process.cwd(),
      'silent',
    );
    console.log(JSON.stringify({
      define: loaded?.config.define,
      reporter: loaded?.config.reporter,
      use: loaded?.config.use,
    }));
  `;
  const output = execFileSync(process.execPath, ['--input-type=module', '--eval', script], {
    cwd,
    env,
    encoding: 'utf8',
  });
  return JSON.parse(output.trim()) as {
    define?: Record<string, unknown>;
    reporter?: unknown;
    use?: { baseURL?: string };
  };
}

function resolvedApiBase(config: { define?: Record<string, unknown> }): string {
  const value = config.define?.__API_BASE_URL__;
  if (typeof value !== 'string') throw new Error('vite.config.ts did not define __API_BASE_URL__.');
  return JSON.parse(value) as string;
}

function loadHelperValue<T>(
  cwd: string,
  env: NodeJS.ProcessEnv,
  expression: string,
): T {
  const source = fs.readFileSync(helpersPath, 'utf8');
  const { outputText } = transpileModule(source, {
    compilerOptions: { module: ModuleKind.ESNext, target: ScriptTarget.ES2020 },
  });
  const outputDir = path.join(repoRoot, 'tmp_eval');
  fs.mkdirSync(outputDir, { recursive: true });
  const outputPath = path.join(outputDir, `helpers-${process.pid}-${Date.now()}.mjs`);
  fs.writeFileSync(outputPath, outputText);
  try {
    const script = `
      const helpers = await import(${JSON.stringify(pathToFileURL(outputPath).href)});
      console.log(JSON.stringify(${expression}));
    `;
    const output = execFileSync(process.execPath, ['--input-type=module', '--eval', script], {
      cwd,
      env,
      encoding: 'utf8',
    });
    return JSON.parse(output.trim()) as T;
  } finally {
    fs.rmSync(outputPath, { force: true });
  }
}

function helpersApiBase(cwd: string, env: NodeJS.ProcessEnv): string {
  return loadHelperValue<string>(cwd, env, 'helpers.API_BASE_URL');
}

function helpersAdminCredentials(
  cwd: string,
  env: NodeJS.ProcessEnv,
): { username: string; password: string } {
  return loadHelperValue<{ username: string; password: string }>(
    cwd,
    env,
    "helpers.credentials('ADMIN')",
  );
}

test('Vite loads .env with VITE > REACT_APP > API precedence and trims slashes', () => {
  const cwd = tempDir('wms-vite-env-');
  fs.writeFileSync(
    path.join(cwd, '.env'),
    [
      'VITE_API_BASE_URL=http://vite-file.test/',
      'REACT_APP_API_BASE_URL=http://react-file.test/',
      'API_BASE_URL=http://api-file.test/',
      '',
    ].join('\n'),
  );

  const fromFile = loadConfig(viteConfigPath, cwd, cleanEnv());
  expect(resolvedApiBase(fromFile)).toBe('http://vite-file.test');

  const processEnv = cleanEnv();
  processEnv.REACT_APP_API_BASE_URL = 'http://react-process.test/';
  const processPrecedence = loadConfig(viteConfigPath, cwd, processEnv);
  expect(resolvedApiBase(processPrecedence)).toBe('http://vite-file.test');

  fs.writeFileSync(
    path.join(cwd, '.env'),
    [
      'REACT_APP_API_BASE_URL=http://react-file.test/',
      'API_BASE_URL=http://api-file.test/',
      '',
    ].join('\n'),
  );
  expect(resolvedApiBase(loadConfig(viteConfigPath, cwd, cleanEnv()))).toBe(
    'http://react-file.test',
  );

  const viteProcessEnv = cleanEnv();
  viteProcessEnv.VITE_API_BASE_URL = 'http://vite-process.test/';
  expect(resolvedApiBase(loadConfig(viteConfigPath, cwd, viteProcessEnv))).toBe(
    'http://vite-process.test',
  );
});

test('Vite strips accidental whitespace from API base URLs', () => {
  const cwd = tempDir('wms-vite-whitespace-');
  const processEnv = cleanEnv();
  processEnv.VITE_API_BASE_URL = ' https://wms -api-7fbc.onrender.com/ ';
  expect(resolvedApiBase(loadConfig(viteConfigPath, cwd, processEnv))).toBe(
    'https://wms-api-7fbc.onrender.com',
  );
});

test('Playwright helpers load the same .env API precedence as Vite', () => {
  const cwd = tempDir('wms-helper-env-');
  fs.writeFileSync(
    path.join(cwd, '.env'),
    [
      'VITE_API_BASE_URL=http://helper-vite.test/',
      'REACT_APP_API_BASE_URL=http://helper-react.test/',
      'API_BASE_URL=http://helper-api.test/',
      '',
    ].join('\n'),
  );
  expect(helpersApiBase(cwd, cleanEnv())).toBe('http://helper-vite.test');

  const processEnv = cleanEnv();
  processEnv.VITE_API_BASE_URL = 'http://helper-process.test/';
  expect(helpersApiBase(cwd, processEnv)).toBe('http://helper-process.test');
});

test('Playwright helpers load EVAL_* credentials from .env with process.env precedence', () => {
  const cwd = tempDir('wms-helper-credentials-');
  fs.writeFileSync(
    path.join(cwd, '.env'),
    [
      'EVAL_ADMIN_USERNAME=file-admin',
      'EVAL_ADMIN_PASSWORD=file-only-disposable-password',
      '',
    ].join('\n'),
  );

  expect(helpersAdminCredentials(cwd, cleanEnv())).toEqual({
    username: 'file-admin',
    password: 'file-only-disposable-password',
  });
  const processEnv = cleanEnv();
  processEnv.EVAL_ADMIN_USERNAME = 'process-admin';
  processEnv.EVAL_ADMIN_PASSWORD = 'process-only-disposable-password';
  expect(helpersAdminCredentials(cwd, processEnv)).toEqual({
    username: 'process-admin',
    password: 'process-only-disposable-password',
  });
});

test('the dev launcher merges .env and lets real process.env win', async () => {
  expect(
    fs.existsSync(startEnvHelperPath),
    'scripts/dev-env.mjs should centralize the launcher environment merge.',
  ).toBe(true);
  const cwd = tempDir('wms-start-env-');
  fs.writeFileSync(
    path.join(cwd, '.env'),
    [
      'HOST=127.0.0.2',
      'PORT=4321',
      'VITE_API_BASE_URL=http://api-file.test/',
      '',
    ].join('\n'),
  );
  const moduleUrl = pathToFileURL(startEnvHelperPath).href;
  const script = `
    const { resolveDevEnv } = await import(${JSON.stringify(moduleUrl)});
    const env = resolveDevEnv(process.cwd());
    console.log(JSON.stringify({
      HOST: env.HOST,
      PORT: env.PORT,
      VITE_API_BASE_URL: env.VITE_API_BASE_URL,
    }));
  `;

  const processEnv = cleanEnv();
  processEnv.HOST = '127.0.0.3';
  processEnv.PORT = '5432';
  const overridden = JSON.parse(
    execFileSync(process.execPath, ['--input-type=module', '--eval', script], {
      cwd,
      env: processEnv,
      encoding: 'utf8',
    }).trim(),
  ) as Record<string, string>;
  expect(overridden).toEqual({
    HOST: '127.0.0.3',
    PORT: '5432',
    VITE_API_BASE_URL: 'http://api-file.test/',
  });

  const fromFile = JSON.parse(
    execFileSync(process.execPath, ['--input-type=module', '--eval', script], {
      cwd,
      env: cleanEnv(),
      encoding: 'utf8',
    }).trim(),
  ) as Record<string, string>;
  expect(fromFile).toEqual({
    HOST: '127.0.0.2',
    PORT: '4321',
    VITE_API_BASE_URL: 'http://api-file.test/',
  });
});

test('Playwright config loads .env UI and JSON report values with process.env precedence', () => {
  const cwd = tempDir('wms-playwright-env-');
  fs.writeFileSync(
    path.join(cwd, '.env'),
    [
      'UI_BASE_URL=http://ui-file.test',
      'BASE_URL=http://base-file.test',
      'PLAYWRIGHT_JSON_OUTPUT_FILE=./tmp_eval/from-file.json',
      '',
    ].join('\n'),
  );

  const fromFile = loadConfig(playwrightConfigPath, cwd, cleanEnv());
  expect(fromFile.use?.baseURL).toBe('http://ui-file.test');
  expect(fromFile.reporter).toEqual([
    ['list'],
    ['json', { outputFile: './tmp_eval/from-file.json' }],
  ]);

  const processEnv = cleanEnv();
  processEnv.UI_BASE_URL = 'http://ui-process.test';
  processEnv.PLAYWRIGHT_JSON_OUTPUT_FILE = './tmp_eval/from-process.json';
  const overridden = loadConfig(playwrightConfigPath, cwd, processEnv);
  expect(overridden.use?.baseURL).toBe('http://ui-process.test');
  expect(overridden.reporter).toEqual([
    ['list'],
    ['json', { outputFile: './tmp_eval/from-process.json' }],
  ]);

  fs.writeFileSync(
    path.join(cwd, '.env'),
    ['BASE_URL=http://base-file.test', ''].join('\n'),
  );
  expect(loadConfig(playwrightConfigPath, cwd, cleanEnv()).use?.baseURL).toBe(
    'http://base-file.test',
  );
});

test('Playwright always configures a full JSON reporter and honors its override', () => {
  const cwd = tempDir('wms-playwright-config-');
  const defaultConfig = loadConfig(playwrightConfigPath, cwd, cleanEnv());
  expect(defaultConfig.reporter).toEqual([
    ['list'],
    ['json', { outputFile: './tmp_eval/report.json' }],
  ]);

  const processEnv = cleanEnv();
  processEnv.PLAYWRIGHT_JSON_OUTPUT_FILE = './custom-eval/full-report.json';
  const overridden = loadConfig(playwrightConfigPath, cwd, processEnv);
  expect(overridden.reporter).toEqual([
    ['list'],
    ['json', { outputFile: './custom-eval/full-report.json' }],
  ]);
});
