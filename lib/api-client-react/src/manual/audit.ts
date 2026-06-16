import { useQuery, type UseQueryOptions } from "@tanstack/react-query";
import { customFetch } from "../custom-fetch";

export type AuditEntityType = "employee" | "user" | "task" | "settings";
export type AuditAction = "create" | "update" | "delete";

export interface AuditLogEntry {
  id: string;
  entityType: AuditEntityType;
  entityId: string | null;
  entityLabel: string | null;
  action: AuditAction;
  field: string | null;
  oldValue: string | null;
  newValue: string | null;
  changedByName: string | null;
  changedAt: string;
}

export interface AuditLogParams {
  entityType?: AuditEntityType;
  action?: AuditAction;
  before?: string;
  limit?: number;
}

const buildQuery = (params?: AuditLogParams): string => {
  if (!params) return "";
  const search = new URLSearchParams();
  if (params.entityType) search.set("entityType", params.entityType);
  if (params.action) search.set("action", params.action);
  if (params.before) search.set("before", params.before);
  if (params.limit != null) search.set("limit", String(params.limit));
  const qs = search.toString();
  return qs ? `?${qs}` : "";
};

export const getAuditLogQueryKey = (params?: AuditLogParams) =>
  ["/api/audit", params ?? {}] as const;

export const getAuditLog = async (
  params?: AuditLogParams,
  options?: RequestInit,
): Promise<AuditLogEntry[]> => {
  return customFetch<AuditLogEntry[]>(`/api/audit${buildQuery(params)}`, {
    ...options,
    method: "GET",
  });
};

export function useGetAuditLog(
  params?: AuditLogParams,
  options?: {
    query?: Partial<UseQueryOptions<AuditLogEntry[], unknown, AuditLogEntry[]>>;
  },
) {
  return useQuery({
    queryKey: getAuditLogQueryKey(params),
    queryFn: ({ signal }) => getAuditLog(params, { signal }),
    ...(options?.query ?? {}),
  });
}
