import { useAuth } from "@/lib/auth";
import { useListUsers, useCreateEmployee, getListEmployeesQueryKey } from "@workspace/api-client-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { useLocation } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, ArrowLeft } from "lucide-react";
import { Link } from "wouter";

const PERSONAL_GRADES = [
  "JUNIOR MANAGEMENT",
  "EXECUTIVE",
  "FM AND STATION",
  "SENIOR EXECUTIVE",
] as const;

const DEPARTMENTS = [
  "SCMT – Customer Care, Health Sector",
  "SOMT – Health Sector",
  "SCMT – Supply Chain Management – Health Sector",
  "Assistant Business Development Manager Medical – BDM",
  "After Sales Services Department, Health Sector",
  "Credit Control Department",
  "Medical – Sales Operations",
  "Technical Sales – IVD Private, Health Sector",
] as const;

const formSchema = z.object({
  empNumber: z.string().min(1, "Employee Number is required"),
  empName: z.string().min(2, "Name must be at least 2 characters"),
  position: z.string().min(2, "Position is required"),
  department: z.enum(DEPARTMENTS, { errorMap: () => ({ message: "Department is required" }) }),
  personalGrade: z.enum(PERSONAL_GRADES, { errorMap: () => ({ message: "Personal Grade is required" }) }),
  supervisorId: z.string().optional(),
  userId: z.string().optional(),
  probationStartDate: z.string().min(1, "Start date is required"),
});

export default function EmployeeNew() {
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const { data: users } = useListUsers();
  
  const supervisors = users?.filter(u => u.role === "supervisor" || u.role === "hr_admin") || [];
  const employeeUsers = users?.filter(u => u.role === "employee") || [];
  
  const createMutation = useCreateEmployee({
    mutation: {
      onSuccess: (data) => {
        queryClient.invalidateQueries({ queryKey: getListEmployeesQueryKey() });
        toast({ title: "Success", description: "Employee added successfully" });
        setLocation(`/employees/${data.id}`);
      },
      onError: (err: any) => {
        toast({ title: "Error", description: err.message || "Could not add employee", variant: "destructive" });
      }
    }
  });

  const { register, handleSubmit, formState: { errors } } = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema)
  });

  const onSubmit = (data: z.infer<typeof formSchema>) => {
    createMutation.mutate({ data: data as any });
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <Link href="/dashboard">
        <Button variant="ghost" className="text-muted-foreground hover:text-foreground -ml-4">
          <ArrowLeft className="w-4 h-4 mr-2" /> Back to Dashboard
        </Button>
      </Link>
      
      <Card className="shadow-lg border-border">
        <CardHeader className="bg-slate-50/50 border-b border-border">
          <CardTitle className="text-2xl">Add New Employee</CardTitle>
        </CardHeader>
        <CardContent className="p-6 md:p-8">
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-8">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <Label htmlFor="empNumber">Employee Number</Label>
                <Input id="empNumber" {...register("empNumber")} className="h-11 rounded-xl bg-slate-50" />
                {errors.empNumber && <p className="text-sm text-destructive">{errors.empNumber.message}</p>}
              </div>

              <div className="space-y-2">
                <Label htmlFor="empName">Full Name</Label>
                <Input id="empName" {...register("empName")} className="h-11 rounded-xl bg-slate-50" />
                {errors.empName && <p className="text-sm text-destructive">{errors.empName.message}</p>}
              </div>

              <div className="space-y-2">
                <Label htmlFor="position">Position</Label>
                <Input id="position" {...register("position")} className="h-11 rounded-xl bg-slate-50" />
                {errors.position && <p className="text-sm text-destructive">{errors.position.message}</p>}
              </div>

              <div className="space-y-2">
                <Label htmlFor="department">Department</Label>
                <select
                  id="department"
                  {...register("department")}
                  defaultValue=""
                  className="flex h-11 w-full rounded-xl border border-input bg-slate-50 px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <option value="" disabled>-- Select Department --</option>
                  {DEPARTMENTS.map(d => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
                {errors.department && <p className="text-sm text-destructive">{errors.department.message}</p>}
              </div>

              <div className="space-y-2">
                <Label htmlFor="personalGrade">Personal Grade</Label>
                <select
                  id="personalGrade"
                  {...register("personalGrade")}
                  defaultValue=""
                  className="flex h-11 w-full rounded-xl border border-input bg-slate-50 px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <option value="" disabled>-- Select Personal Grade --</option>
                  {PERSONAL_GRADES.map(g => (
                    <option key={g} value={g}>{g}</option>
                  ))}
                </select>
                {errors.personalGrade && <p className="text-sm text-destructive">{errors.personalGrade.message}</p>}
              </div>

              <div className="space-y-2">
                <Label htmlFor="supervisorId">Assign Supervisor</Label>
                <select 
                  id="supervisorId" 
                  {...register("supervisorId")} 
                  className="flex h-11 w-full rounded-xl border border-input bg-slate-50 px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <option value="">-- Select Supervisor --</option>
                  {supervisors.map(s => (
                    <option key={s.id} value={s.id}>{s.name} ({s.role})</option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="userId">Linked User Account</Label>
                <select
                  id="userId"
                  {...register("userId")}
                  className="flex h-11 w-full rounded-xl border border-input bg-slate-50 px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <option value="">-- Not linked --</option>
                  {employeeUsers.map(u => (
                    <option key={u.id} value={u.id}>{u.name} ({u.email})</option>
                  ))}
                </select>
                <p className="text-xs text-muted-foreground">Links this record to the login account the employee uses to access My Probation and upload task files.</p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="probationStartDate">Probation Start Date</Label>
                <Input id="probationStartDate" type="date" {...register("probationStartDate")} className="h-11 rounded-xl bg-slate-50" />
                {errors.probationStartDate && <p className="text-sm text-destructive">{errors.probationStartDate.message}</p>}
              </div>
            </div>

            <div className="flex justify-end gap-4 pt-4 border-t border-border">
              <Link href="/dashboard">
                <Button variant="outline" type="button" className="h-11 px-8 rounded-xl">Cancel</Button>
              </Link>
              <Button type="submit" disabled={createMutation.isPending} className="h-11 px-8 rounded-xl shadow-lg shadow-primary/20">
                {createMutation.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                Create Employee
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
