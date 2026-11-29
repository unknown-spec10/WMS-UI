export type Role = 'ADMIN' | 'AUDITOR' | 'TECHNICIAN';

export interface UserPayload {
  id: number;
  username: string;
  role: Role;
  is_active: boolean;
  date_joined?: string;
}

export interface AuthResponse {
  access: string;
  refresh: string;
  user: UserPayload;
}

export interface WarehouseSummary {
  total_storage: number;
  occupied: number;
  free: number;
}

export type LocationStatus = 'FREE' | 'OCCUPIED' | 'TRANSFER';

/** Nested pallet summary embedded in each GET /api/warehouse/ location. */
export interface WarehousePallet {
  id: number;
  pallet_number: string;
  barcode: string;
  product_name: string;
  quantity: number;
  loaded_at: string;
}

export interface WarehouseLocation {
  code: string;
  col: string;
  row: number;
  location_type: 'STORAGE' | 'TRANSFER';
  status: LocationStatus;
  pallet: WarehousePallet | null;
}

export interface WarehouseResponse {
  summary: WarehouseSummary;
  locations: WarehouseLocation[];
}

export interface Pallet {
  id: number;
  pallet_number: string;
  barcode: string;
  product_name: string;
  quantity: number;
  location_code: string | null;
  loaded_at: string;
}

export interface LoadPalletPayload {
  pallet_number: string;
  barcode: string;
  product_name: string;
  quantity: number;
  destination: string;
}

export interface LoadPalletResponse {
  detail: string;
  location_code: string;
  pallet: Pallet;
}

export interface UnloadPalletResponse {
  detail: string;
  location_code: string;
  unloaded_pallet_number: string;
}

export interface Shuttle {
  identifier: string | null;
  status: string;
  battery_level: number;
  updated_at: string | null;
}

export interface HistoryPoint {
  date: string;
  occupied: number;
  free: number;
  is_live: boolean;
}

export interface StockMovement {
  id: number;
  action: 'LOAD' | 'UNLOAD';
  pallet_number: string;
  product_name: string;
  location_code: string;
  performed_by: string;
  timestamp: string;
}

export interface DashboardResponse {
  current: WarehouseSummary;
  history: HistoryPoint[];
  active_pallets: Pallet[];
  recent_movements: StockMovement[];
}

export interface CreateUserPayload {
  username: string;
  password: string;
  role: Role;
}

export interface UpdateUserPayload {
  role?: Role;
  password?: string;
  is_active?: boolean;
}
