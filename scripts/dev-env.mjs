import { loadEnv } from 'vite';

/** Merge Vite's .env files with the real environment, giving process.env priority. */
export function resolveDevEnv(cwd = process.cwd()) {
  const fileEnv = loadEnv('development', cwd, '');
  return { ...fileEnv, ...process.env };
}
