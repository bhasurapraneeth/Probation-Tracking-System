import { useEffect, useState } from "react";
import { useGetSettings, useUpdateSettings, getGetSettingsQueryKey } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { Loader2, Save, Mail, Building, SendHorizonal, CheckCircle2, XCircle } from "lucide-react";

export default function SettingsPage() {
  const { data: settings, isLoading } = useGetSettings();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [testState, setTestState] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [testMessage, setTestMessage] = useState("");

  const updateMutation = useUpdateSettings({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetSettingsQueryKey() });
        toast({ title: "Settings saved successfully" });
      }
    }
  });

  const { register, handleSubmit, reset } = useForm();

  useEffect(() => {
    if (settings) {
      reset(settings);
    }
  }, [settings, reset]);

  const onSubmit = (data: any) => {
    updateMutation.mutate({ data });
  };

  const handleTestEmail = async () => {
    setTestState("loading");
    setTestMessage("");
    try {
      const token = localStorage.getItem("token");
      const res = await fetch("/api/settings/test-email", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (json.success) {
        setTestState("success");
        setTestMessage(json.message);
      } else {
        setTestState("error");
        setTestMessage(json.error || "Unknown error");
      }
    } catch {
      setTestState("error");
      setTestMessage("Could not reach the server.");
    }
  };

  if (isLoading) return <div className="p-12 text-center"><Loader2 className="w-8 h-8 animate-spin mx-auto text-primary" /></div>;

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-foreground">System Settings</h1>
        <p className="text-muted-foreground mt-1">Configure global application parameters</p>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
        <Card className="border-border shadow-sm">
          <CardHeader className="bg-slate-50 border-b border-border">
            <CardTitle className="flex items-center gap-2"><Building className="w-5 h-5 text-primary"/> General Configuration</CardTitle>
            <CardDescription>Company details and notifications</CardDescription>
          </CardHeader>
          <CardContent className="p-6 grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-2">
              <Label>Company Name</Label>
              <Input {...register("company_name")} className="bg-slate-50" />
            </div>
            <div className="space-y-2">
              <Label>Director Email (For Escalations)</Label>
              <Input type="email" {...register("director_email")} className="bg-slate-50" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-border shadow-sm">
          <CardHeader className="bg-slate-50 border-b border-border">
            <CardTitle className="flex items-center gap-2"><Mail className="w-5 h-5 text-primary"/> Email SMTP Setup</CardTitle>
            <CardDescription>Credentials for automated task reminders</CardDescription>
          </CardHeader>
          <CardContent className="p-6 grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-2">
              <Label>SMTP Host</Label>
              <Input {...register("smtp_host")} placeholder="smtp.gmail.com" className="bg-slate-50" />
            </div>
            <div className="space-y-2">
              <Label>SMTP Port</Label>
              <Input type="number" {...register("smtp_port")} placeholder="587" className="bg-slate-50" />
            </div>
            <div className="space-y-2">
              <Label>SMTP Username</Label>
              <Input type="email" {...register("smtp_user")} placeholder="noreply@domain.com" className="bg-slate-50" />
            </div>
            <div className="space-y-2">
              <Label>SMTP Password (App Password)</Label>
              <Input type="password" {...register("smtp_pass")} className="bg-slate-50" placeholder="••••••••" />
            </div>
          </CardContent>
          <div className="px-6 pb-6 border-t border-border pt-4 flex flex-col sm:flex-row sm:items-center gap-3">
            <Button
              type="button"
              variant="outline"
              onClick={handleTestEmail}
              disabled={testState === "loading"}
              className="gap-2"
            >
              {testState === "loading"
                ? <Loader2 className="w-4 h-4 animate-spin" />
                : <SendHorizonal className="w-4 h-4" />}
              Send Test Email
            </Button>
            {testState === "success" && (
              <span className="flex items-center gap-1.5 text-sm font-medium text-emerald-700">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                {testMessage}
              </span>
            )}
            {testState === "error" && (
              <span className="flex items-center gap-1.5 text-sm font-medium text-rose-700">
                <XCircle className="w-4 h-4 shrink-0" />
                {testMessage}
              </span>
            )}
          </div>
        </Card>

        <div className="flex justify-end">
          <Button type="submit" size="lg" disabled={updateMutation.isPending} className="shadow-lg shadow-primary/20">
            {updateMutation.isPending ? <Loader2 className="w-5 h-5 mr-2 animate-spin" /> : <Save className="w-5 h-5 mr-2" />}
            Save Settings
          </Button>
        </div>
      </form>
    </div>
  );
}
