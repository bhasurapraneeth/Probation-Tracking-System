import { customFetch } from "../custom-fetch";

export interface ApplyTemplateTaskInput {
  monthNumber: number;
  taskName: string;
  description?: string;
  dueDate: string;
  assigneeRole?: "supervisor" | "trainer";
  assigneeUserId?: string | null;
  isScored?: boolean;
}

export interface ApplyTemplateResponse {
  created: number;
  tasks: unknown[];
}

export const applyTaskTemplate = async (
  employeeId: string,
  tasks: ApplyTemplateTaskInput[],
  options?: RequestInit,
): Promise<ApplyTemplateResponse> => {
  return customFetch<ApplyTemplateResponse>(
    `/api/employees/${employeeId}/tasks/apply-template`,
    {
      ...options,
      method: "POST",
      headers: { "Content-Type": "application/json", ...options?.headers },
      body: JSON.stringify({ tasks }),
    },
  );
};
