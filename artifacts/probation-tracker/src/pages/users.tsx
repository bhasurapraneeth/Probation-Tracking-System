import { useState } from "react";
import { useListUsers, useCreateUser, useUpdateUser, useDeleteUser, getListUsersQueryKey, type User } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Plus, Pencil, Trash2, ShieldCheck, Loader2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";

const userSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(6),
  role: z.enum(["hr_admin", "supervisor", "trainer", "employee"]),
  isDirector: z.boolean().default(false)
});

const editUserSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(6).or(z.literal("")),
  role: z.enum(["hr_admin", "supervisor", "trainer", "employee"]),
  isDirector: z.boolean().default(false)
});

export default function UsersPage() {
  const { data: users, isLoading } = useListUsers();
  const [isOpen, setIsOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const createMutation = useCreateUser({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListUsersQueryKey() });
        toast({ title: "User created" });
        setIsOpen(false);
      }
    }
  });

  const updateMutation = useUpdateUser({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListUsersQueryKey() });
        toast({ title: "User updated" });
        setEditingUser(null);
      }
    }
  });

  const deleteMutation = useDeleteUser({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListUsersQueryKey() });
        toast({ title: "User archived" });
      }
    }
  });

  const { register, handleSubmit, reset } = useForm<z.infer<typeof userSchema>>({
    resolver: zodResolver(userSchema)
  });

  const editForm = useForm<z.infer<typeof editUserSchema>>({
    resolver: zodResolver(editUserSchema)
  });

  const onSubmit = (data: z.infer<typeof userSchema>) => {
    createMutation.mutate({ data: data as any });
  };

  const onEditSubmit = (data: z.infer<typeof editUserSchema>) => {
    if (!editingUser) return;
    // Omit password when left blank so the existing one is kept
    const { password, ...rest } = data;
    const payload: Record<string, any> = { ...rest };
    if (password) payload.password = password;
    updateMutation.mutate({ id: editingUser.id, data: payload as any });
  };

  const handleOpen = () => {
    reset();
    setIsOpen(true);
  };

  const handleEdit = (u: User) => {
    setEditingUser(u);
    editForm.reset({
      name: u.name,
      email: u.email,
      password: "",
      role: u.role as z.infer<typeof editUserSchema>["role"],
      isDirector: u.isDirector
    });
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">User Management</h1>
          <p className="text-muted-foreground mt-1">Manage system access and roles</p>
        </div>
        <Button onClick={handleOpen} className="shadow-md">
          <Plus className="w-4 h-4 mr-2" /> Add User
        </Button>
      </div>

      <Card className="border-border shadow-sm">
        <Table>
          <TableHeader className="bg-slate-50">
            <TableRow>
              <TableHead>NAME</TableHead>
              <TableHead>EMAIL</TableHead>
              <TableHead>ROLE</TableHead>
              <TableHead>DIRECTOR?</TableHead>
              <TableHead className="text-right">ACTIONS</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow><TableCell colSpan={5} className="text-center py-8">Loading...</TableCell></TableRow>
            ) : (
              users?.map(u => (
                <TableRow key={u.id}>
                  <TableCell className="font-semibold">{u.name}</TableCell>
                  <TableCell className="text-slate-600">{u.email}</TableCell>
                  <TableCell>
                    <span className="px-2 py-1 bg-slate-100 rounded-md text-xs font-bold uppercase text-slate-600 border">
                      {u.role.replace('_', ' ')}
                    </span>
                  </TableCell>
                  <TableCell>{u.isDirector ? <ShieldCheck className="w-5 h-5 text-primary" /> : "-"}</TableCell>
                  <TableCell className="text-right">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-slate-500 hover:text-primary hover:bg-slate-100"
                      onClick={() => handleEdit(u)}
                    >
                      <Pencil className="w-4 h-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-rose-500 hover:text-rose-600 hover:bg-rose-50"
                      title="Archive user"
                      onClick={() => {
                        if(confirm("Archive this user? They will be removed from active lists and can no longer log in, but their name stays on historical records.")) deleteMutation.mutate({ id: u.id });
                      }}
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </Card>

      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create New User</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 pt-4">
            <div className="space-y-2">
              <Label>Full Name</Label>
              <Input {...register("name")} />
            </div>
            <div className="space-y-2">
              <Label>Email</Label>
              <Input type="email" {...register("email")} />
            </div>
            <div className="space-y-2">
              <Label>Password</Label>
              <Input type="password" {...register("password")} />
            </div>
            <div className="space-y-2">
              <Label>Role</Label>
              <select {...register("role")} className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-primary">
                <option value="hr_admin">HR Admin</option>
                <option value="supervisor">Supervisor</option>
                <option value="trainer">Trainer</option>
                <option value="employee">Employee</option>
              </select>
            </div>
            <div className="flex items-center gap-2 mt-4">
              <input type="checkbox" id="isDir" {...register("isDirector")} className="w-4 h-4 rounded border-slate-300 text-primary focus:ring-primary" />
              <Label htmlFor="isDir" className="font-normal cursor-pointer">Set as Director</Label>
            </div>
            <Button type="submit" className="w-full mt-6" disabled={createMutation.isPending}>
              {createMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Create User"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!editingUser} onOpenChange={(open) => { if (!open) setEditingUser(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit User</DialogTitle>
          </DialogHeader>
          <form onSubmit={editForm.handleSubmit(onEditSubmit)} className="space-y-4 pt-4">
            <div className="space-y-2">
              <Label>Full Name</Label>
              <Input {...editForm.register("name")} />
            </div>
            <div className="space-y-2">
              <Label>Email</Label>
              <Input type="email" {...editForm.register("email")} />
            </div>
            <div className="space-y-2">
              <Label>Password</Label>
              <Input type="password" placeholder="Leave blank to keep current password" {...editForm.register("password")} />
              <p className="text-xs text-muted-foreground">Leave blank to keep the current password.</p>
            </div>
            <div className="space-y-2">
              <Label>Role</Label>
              <select {...editForm.register("role")} className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-primary">
                <option value="hr_admin">HR Admin</option>
                <option value="supervisor">Supervisor</option>
                <option value="trainer">Trainer</option>
                <option value="employee">Employee</option>
              </select>
            </div>
            <div className="flex items-center gap-2 mt-4">
              <input type="checkbox" id="editIsDir" {...editForm.register("isDirector")} className="w-4 h-4 rounded border-slate-300 text-primary focus:ring-primary" />
              <Label htmlFor="editIsDir" className="font-normal cursor-pointer">Set as Director</Label>
            </div>
            <Button type="submit" className="w-full mt-6" disabled={updateMutation.isPending}>
              {updateMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Save Changes"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
