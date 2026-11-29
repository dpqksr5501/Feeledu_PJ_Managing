import { createContext, useContext } from "react";
import type { ReactNode } from "react";
import type {
  Admin,
  Adjustment,
  Device,
  Employee,
  Holiday,
  Payroll,
  Policy,
  ReviewPage,
  Shift,
} from "../../shared/types.ts";
import type { JobRole } from "../../shared/jobs.ts";
export type AuditEntry = {
  id: string;
  actor_name: string | null;
  actor: string;
  action: string;
  target: string;
  detail: string;
  created_at: string;
};
export type SettlementEntry = {
  id: string;
  date_from: string;
  date_to: string;
  version: number;
  total: number;
  created_at: string;
  reason: string;
  name: string;
};
export type AdminData = {
  employees: Employee[];
  jobs: JobRole[];
  records: Shift[];
  reviews: ReviewPage;
  payroll: Payroll;
  policy: Policy;
  holidays: Holiday[];
  adjustments: Adjustment[];
  accounts: Admin[];
  devices: Device[];
  audit: AuditEntry[];
  settlements: SettlementEntry[];
};
type ContextValue = {
  expired: () => void;
  admin: Admin;
  data: AdminData;
  revision: number;
  refresh: (resources?: AdminResource[]) => void;
  mutate: (path: string, body?: unknown, method?: string) => Promise<boolean>;
  open: (title: string, content: ReactNode) => void;
  close: () => void;
  from: string;
  to: string;
  setPeriod: (from: string, to: string) => void;
  navigate: (tab: string) => void;
  viewRecords: (from: string, to: string, id?: string) => void;
};
export type AdminResource = keyof AdminData;
export const AdminContext = createContext<ContextValue | null>(null);
export function useAdmin() {
  return useContext(AdminContext)!;
}
