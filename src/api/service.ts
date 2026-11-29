import { ApiError, apiFetch } from './client';
import type {
  CreateUserPayload,
  DashboardResponse,
  LoadPalletPayload,
  LoadPalletResponse,
  Shuttle,
  UnloadPalletResponse,
  UpdateUserPayload,
  UserPayload,
  WarehouseResponse,
} from './types';

export const getMe = () => apiFetch<UserPayload>('/api/auth/me/');

export const getWarehouse = () => apiFetch<WarehouseResponse>('/api/warehouse/');

export const loadPallet = (payload: LoadPalletPayload) =>
  apiFetch<LoadPalletResponse>('/api/pallets/load/', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export const unloadPallet = (locationCode: string) =>
  apiFetch<UnloadPalletResponse>('/api/pallets/unload/', {
    method: 'POST',
    body: JSON.stringify({ location_code: locationCode }),
  });

export const getShuttle = () => apiFetch<Shuttle>('/api/shuttle/');

export const getDashboard = () => apiFetch<DashboardResponse>('/api/dashboard/');

export const listUsers = () => apiFetch<UserPayload[]>('/api/users/');

export const createUser = (payload: CreateUserPayload) =>
  apiFetch<UserPayload>('/api/users/', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export const updateUser = (id: number, payload: UpdateUserPayload) =>
  apiFetch<UserPayload>(`/api/users/${id}/`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });

export const deleteUser = (id: number) =>
  apiFetch<{ detail: string }>(`/api/users/${id}/`, { method: 'DELETE' });

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return 'Something went wrong. Please try again.';
}
