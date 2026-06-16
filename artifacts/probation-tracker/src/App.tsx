import { Switch, Route, Router as WouterRouter, Redirect, useLocation } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider, useAuth } from "@/lib/auth";
import { Layout } from "@/components/layout";
import { Loader2 } from "lucide-react";
import { setAuthTokenGetter } from "@workspace/api-client-react";

import Login from "@/pages/login";
import Dashboard from "@/pages/dashboard";
import EmployeeNew from "@/pages/employee-new";
import EmployeeDetail from "@/pages/employee-detail";
import UsersPage from "@/pages/users";
import SettingsPage from "@/pages/settings";
import AuditLogPage from "@/pages/audit-log";
import DeletionRequestsPage from "@/pages/deletion-requests";
import MyRequestsPage from "@/pages/my-requests";
import MyProbation from "@/pages/my-probation";
import NotFound from "@/pages/not-found";

// Register auth token getter so all API calls automatically include JWT
setAuthTokenGetter(() => localStorage.getItem("token"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function Protected({ children, allowedRoles }: { children: React.ReactNode, allowedRoles?: string[] }) {
  const { user, isLoading } = useAuth();
  
  if (isLoading) {
    return <div className="min-h-screen flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div>;
  }
  
  if (!user) {
    return <Redirect to="/login" />;
  }
  
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Redirect to="/dashboard" />; // Fallback route
  }
  
  return <Layout>{children}</Layout>;
}

function DefaultRoute() {
  const { user, isLoading } = useAuth();
  if (isLoading) return <div className="min-h-screen flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div>;
  if (!user) return <Redirect to="/login" />;
  if (user.role === 'employee') return <Redirect to="/my-probation" />;
  return <Redirect to="/dashboard" />;
}

function Router() {
  return (
    <Switch>
      <Route path="/login" component={Login} />
      
      <Route path="/dashboard">
        <Protected allowedRoles={["hr_admin", "supervisor", "trainer"]}>
          <Dashboard />
        </Protected>
      </Route>
      
      <Route path="/employees/new">
        <Protected allowedRoles={["hr_admin"]}>
          <EmployeeNew />
        </Protected>
      </Route>
      
      <Route path="/employees/:id">
        {params => (
          <Protected allowedRoles={["hr_admin", "supervisor", "trainer"]}>
            <EmployeeDetail id={params.id} />
          </Protected>
        )}
      </Route>
      
      <Route path="/users">
        <Protected allowedRoles={["hr_admin"]}>
          <UsersPage />
        </Protected>
      </Route>
      
      <Route path="/settings">
        <Protected allowedRoles={["hr_admin"]}>
          <SettingsPage />
        </Protected>
      </Route>

      <Route path="/audit-log">
        <Protected allowedRoles={["hr_admin"]}>
          <AuditLogPage />
        </Protected>
      </Route>

      <Route path="/deletion-requests">
        <Protected allowedRoles={["hr_admin"]}>
          <DeletionRequestsPage />
        </Protected>
      </Route>

      <Route path="/my-requests">
        <Protected allowedRoles={["supervisor", "trainer"]}>
          <MyRequestsPage />
        </Protected>
      </Route>
      
      <Route path="/my-probation">
        <Protected allowedRoles={["employee"]}>
          <MyProbation />
        </Protected>
      </Route>

      <Route path="/" component={DefaultRoute} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          <AuthProvider>
            <Router />
          </AuthProvider>
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
