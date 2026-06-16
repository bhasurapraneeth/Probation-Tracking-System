import { useQuery, type UseQueryOptions } from "@tanstack/react-query";
import { customFetch } from "../custom-fetch";

export interface TaskByEmployee {
  id: string;
  employeeId: string;
  monthNumber: number;
  taskName: string;
  marks: number | null;
  status: "pending" | "submitted" | "overdue";
  isScored: boolean;
  completed: boolean | null;
  dueDate: string;
}

export const getTasksByEmployeesQueryKey = () => ["/api/tasks/by-employees"] as const;

export const getTasksByEmployees = async (
  options?: RequestInit,
): Promise<TaskByEmployee[]> => {
  return customFetch<TaskByEmployee[]>("/api/tasks/by-employees", {
    ...options,
    method: "GET",
  });
};

export function useGetTasksByEmployees(options?: {
  query?: Partial<UseQueryOptions<TaskByEmployee[], unknown, TaskByEmployee[]>>;
}) {
  return useQuery({
    queryKey: getTasksByEmployeesQueryKey(),
    queryFn: ({ signal }) => getTasksByEmployees({ signal }),
    ...(options?.query ?? {}),
  });
}
