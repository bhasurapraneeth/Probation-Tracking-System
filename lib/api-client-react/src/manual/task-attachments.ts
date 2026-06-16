import { useQuery, type UseQueryOptions } from "@tanstack/react-query";
import { customFetch } from "../custom-fetch";

// File metadata for an attachment on a monthly task. The raw bytes are never
// included in JSON responses — they are streamed by the download endpoint.
export interface TaskAttachment {
  id: string;
  taskId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedBy: string | null;
  uploadedByName: string | null;
  createdAt: string;
}

export const getListTaskAttachmentsQueryKey = (taskId: string) =>
  [`/api/tasks/${taskId}/attachments`] as const;

export const listTaskAttachments = async (
  taskId: string,
  options?: RequestInit,
): Promise<TaskAttachment[]> => {
  return customFetch<TaskAttachment[]>(`/api/tasks/${taskId}/attachments`, {
    ...options,
    method: "GET",
  });
};

export function useListTaskAttachments(
  taskId: string,
  options?: {
    query?: Partial<UseQueryOptions<TaskAttachment[], unknown, TaskAttachment[]>>;
  },
) {
  return useQuery({
    queryKey: getListTaskAttachmentsQueryKey(taskId),
    queryFn: ({ signal }) => listTaskAttachments(taskId, { signal }),
    enabled: !!taskId,
    ...(options?.query ?? {}),
  });
}

// Upload a single file as multipart/form-data. The browser sets the multipart
// boundary on the Content-Type header automatically (customFetch leaves it
// alone for non-string bodies) and the bearer token is attached as usual.
export const uploadTaskAttachment = async (
  taskId: string,
  file: File,
  options?: RequestInit,
): Promise<TaskAttachment> => {
  const formData = new FormData();
  formData.append("file", file);
  return customFetch<TaskAttachment>(`/api/tasks/${taskId}/attachments`, {
    ...options,
    method: "POST",
    body: formData,
  });
};

export const downloadTaskAttachment = async (
  taskId: string,
  attachmentId: string,
  options?: RequestInit,
): Promise<Blob> => {
  return customFetch<Blob>(
    `/api/tasks/${taskId}/attachments/${attachmentId}/download`,
    { ...options, method: "GET", responseType: "blob" },
  );
};

export const deleteTaskAttachment = async (
  taskId: string,
  attachmentId: string,
  options?: RequestInit,
): Promise<void> => {
  await customFetch<void>(
    `/api/tasks/${taskId}/attachments/${attachmentId}`,
    { ...options, method: "DELETE" },
  );
};
