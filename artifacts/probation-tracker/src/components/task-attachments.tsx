import { useRef } from "react";
import {
  useListTaskAttachments,
  uploadTaskAttachment,
  downloadTaskAttachment,
  deleteTaskAttachment,
  getListTaskAttachmentsQueryKey,
} from "@workspace/api-client-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { format, parseISO } from "date-fns";
import { Paperclip, Upload, Download, Trash2, Loader2, FileText } from "lucide-react";

// Keep these in sync with the server (artifacts/api-server/src/routes/tasks.ts).
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIME = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "text/plain",
  "text/csv",
]);
const ACCEPT = ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.png,.jpg,.jpeg,.gif,.webp,.txt,.csv";

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

interface TaskAttachmentsProps {
  taskId: string;
  /** Whether the current user may upload files to this task. */
  canUpload: boolean;
  /** The current user's id — used to decide which files they may delete. */
  currentUserId: string;
  /** HR admins may delete any file (not just their own uploads). */
  isAdmin: boolean;
}

export function TaskAttachments({ taskId, canUpload, currentUserId, isAdmin }: TaskAttachmentsProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { data: files, isLoading } = useListTaskAttachments(taskId);

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: getListTaskAttachmentsQueryKey(taskId) });

  const uploadMutation = useMutation({
    mutationFn: (file: File) => uploadTaskAttachment(taskId, file),
    onSuccess: () => {
      toast({ title: "File uploaded" });
      invalidate();
    },
    onError: (err: any) => {
      toast({ title: "Upload failed", description: err?.message ?? "Please try again", variant: "destructive" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (attId: string) => deleteTaskAttachment(taskId, attId),
    onSuccess: () => {
      toast({ title: "File deleted" });
      invalidate();
    },
    onError: (err: any) => {
      toast({ title: "Delete failed", description: err?.message ?? "Please try again", variant: "destructive" });
    },
  });

  const handlePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow re-selecting the same file later
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      toast({ title: "File too large", description: "Maximum size is 10 MB", variant: "destructive" });
      return;
    }
    if (file.type && !ALLOWED_MIME.has(file.type)) {
      toast({ title: "Unsupported file type", description: "Allowed: PDF, Office docs, images, txt/csv", variant: "destructive" });
      return;
    }
    uploadMutation.mutate(file);
  };

  const handleDownload = async (attId: string, fileName: string) => {
    try {
      const blob = await downloadTaskAttachment(taskId, attId);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch {
      toast({ title: "Download failed", variant: "destructive" });
    }
  };

  const canDelete = (uploadedBy: string | null) => isAdmin || uploadedBy === currentUserId;

  return (
    <div className="mt-3 border-t border-slate-200 pt-3">
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
          <Paperclip className="w-3.5 h-3.5" />
          Attachments{files && files.length > 0 ? ` (${files.length})` : ""}
        </div>
        {canUpload && (
          <>
            <input
              ref={fileInputRef}
              type="file"
              accept={ACCEPT}
              className="hidden"
              onChange={handlePick}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploadMutation.isPending}
            >
              {uploadMutation.isPending ? (
                <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />
              ) : (
                <Upload className="w-3.5 h-3.5 mr-1" />
              )}
              Upload
            </Button>
          </>
        )}
      </div>

      {isLoading ? (
        <div className="flex justify-center py-2">
          <Loader2 className="w-4 h-4 animate-spin text-primary" />
        </div>
      ) : !files || files.length === 0 ? (
        <p className="text-xs text-slate-400 italic py-1">No files uploaded.</p>
      ) : (
        <ul className="space-y-1.5">
          {files.map((f) => (
            <li
              key={f.id}
              className="flex items-center justify-between gap-2 bg-white border rounded-md px-2.5 py-1.5"
            >
              <div className="flex items-center gap-2 min-w-0">
                <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-medium text-slate-700 truncate">{f.fileName}</p>
                  <p className="text-[10px] text-slate-400">
                    {formatSize(f.sizeBytes)}
                    {f.uploadedByName ? ` · ${f.uploadedByName}` : ""}
                    {` · ${format(parseISO(f.createdAt), "MMM dd, yyyy")}`}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  onClick={() => handleDownload(f.id, f.fileName)}
                  title="Download"
                >
                  <Download className="w-3.5 h-3.5" />
                </Button>
                {canDelete(f.uploadedBy) && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                    onClick={() => deleteMutation.mutate(f.id)}
                    disabled={deleteMutation.isPending}
                    title="Delete"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
