import { expect, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { loadEnv } from 'vite';
import type {
  DashboardResponse,
  UserPayload,
  WarehouseResponse,
} from '../src/api/types';

// Mirrors vite.config.ts name precedence and .env loading. loadEnv also keeps
// real process.env values ahead of values with the same name from disk.
const testEnv = loadEnv('test', process.cwd(), '');

export function requireEnv(name: string): string {
  const value = (testEnv[name] || '').trim();
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

export const API_BASE_URL = (
  testEnv.VITE_API_BASE_URL ||
  testEnv.REACT_APP_API_BASE_URL ||
  testEnv.API_BASE_URL ||
  'http://127.0.0.1:8000'
).replace(/\/+$/, '');

export interface Credentials {
  username: string;
  password: string;
}

export function credentials(role: 'ADMIN' | 'AUDITOR' | 'TECHNICIAN'): Credentials {
  return {
    username: requireEnv(`EVAL_${role}_USERNAME`),
    password: requireEnv(`EVAL_${role}_PASSWORD`),
  };
}

export async function loginViaUI(page: Page, creds: Credentials): Promise<void> {
  await page.goto('/login');
  await page.getByTestId('username').fill(creds.username);
  await page.getByTestId('password').fill(creds.password);
  await page.getByTestId('login-button').click();
  await expect(page).not.toHaveURL(/\/login$/);
}

export async function getAccessToken(page: Page): Promise<string> {
  const token = await page.evaluate(() => localStorage.getItem('wms.access'));
  if (!token) throw new Error('No access token found in localStorage after login.');
  return token;
}

interface ApiCallOptions {
  token?: string;
  body?: unknown;
}

export async function apiCall<T = unknown>(
  request: APIRequestContext,
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  options: ApiCallOptions = {},
): Promise<{ status: number; payload: T }> {
  const headers: Record<string, string> = {};
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  const response = await request.fetch(`${API_BASE_URL}${path}`, {
    method,
    headers,
    ...(options.body !== undefined ? { data: options.body } : {}),
  });
  const text = await response.text();
  let payload: T;
  if (!text) {
    payload = null as T;
  } else {
    try {
      payload = JSON.parse(text) as T;
    } catch {
      payload = text as T;
    }
  }
  return { status: response.status(), payload };
}

export function waitForGrid(page: Page): Promise<void> {
  return expect(page.getByTestId('warehouse-grid')).toBeVisible().then(() => undefined);
}

export function firstFreeCell(page: Page): Locator {
  return page.locator('[data-code][data-status="FREE"]').first();
}

export function cellByCode(page: Page, code: string): Locator {
  return page.getByTestId(`location-cell-${code}`);
}

export async function cellCode(cell: Locator): Promise<string> {
  const code = await cell.getAttribute('data-code');
  if (!code) throw new Error('Warehouse cell is missing data-code.');
  return code;
}

export type { DashboardResponse, UserPayload, WarehouseResponse };
