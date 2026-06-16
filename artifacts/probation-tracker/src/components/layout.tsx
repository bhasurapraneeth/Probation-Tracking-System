import { Link, useLocation } from "wouter";
import { useAuth } from "@/lib/auth";
import { useGetPendingDeletionRequestCount, getGetPendingDeletionRequestCountQueryKey } from "@workspace/api-client-react";
import {
  LayoutDashboard, Users, Settings, UserPlus, LogOut,
  ClipboardList, Menu, ShieldCheck, PanelLeftClose, PanelLeft, History, Trash2, FileClock
} from "lucide-react";
import { useState, useEffect } from "react";
import { clsx } from "clsx";
import { motion, AnimatePresence } from "framer-motion";
import { Button } from "@/components/ui/button";

const SIDEBAR_HIDDEN_KEY = "sidebarHidden";

export function Layout({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const [location] = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [sidebarHidden, setSidebarHidden] = useState(
    () => localStorage.getItem(SIDEBAR_HIDDEN_KEY) === "true"
  );

  useEffect(() => {
    localStorage.setItem(SIDEBAR_HIDDEN_KEY, String(sidebarHidden));
  }, [sidebarHidden]);

  const isAdmin = user?.role === "hr_admin";
  const isSupervisor = user?.role === "supervisor";
  const isTrainer = user?.role === "trainer";
  const isEmployee = user?.role === "employee";

  // Pending task-deletion requests awaiting HR review (badge in the nav).
  const { data: pendingDeletions } = useGetPendingDeletionRequestCount({
    query: {
      enabled: isAdmin,
      refetchInterval: 60000,
      queryKey: getGetPendingDeletionRequestCountQueryKey(),
    },
  });
  const pendingDeletionCount = pendingDeletions?.count ?? 0;

  const navItems: { title: string; href: string; icon: typeof LayoutDashboard; badge?: number }[] = [
    ...(isAdmin || isSupervisor || isTrainer ? [{ title: "Dashboard", href: "/dashboard", icon: LayoutDashboard }] : []),
    ...(isAdmin ? [
      { title: "Add Employee", href: "/employees/new", icon: UserPlus },
      { title: "Users", href: "/users", icon: Users },
      { title: "Deletion Requests", href: "/deletion-requests", icon: Trash2, badge: pendingDeletionCount },
      { title: "Audit Log", href: "/audit-log", icon: History },
      { title: "Settings", href: "/settings", icon: Settings },
    ] : []),
    ...(isSupervisor || isTrainer ? [{ title: "My Requests", href: "/my-requests", icon: FileClock }] : []),
    ...(isEmployee ? [{ title: "My Probation", href: "/my-probation", icon: ClipboardList }] : [])
  ];

  const SidebarContent = ({ onHide }: { onHide?: () => void }) => (
    <>
      <div className="h-16 flex items-center px-6 border-b border-sidebar-border bg-sidebar-accent/50">
        <ShieldCheck className="w-6 h-6 text-sidebar-primary mr-3" />
        <span className="font-display font-bold text-lg text-sidebar-foreground tracking-wide">Probation Tracker</span>
        {onHide && (
          <Button
            variant="ghost"
            size="icon"
            onClick={onHide}
            title="Hide side panel"
            aria-label="Hide side panel"
            className="ml-auto text-sidebar-foreground/60 hover:bg-sidebar-accent hover:text-sidebar-foreground"
          >
            <PanelLeftClose className="w-5 h-5" />
          </Button>
        )}
      </div>
      <div className="flex-1 overflow-y-auto py-6 px-4 space-y-1">
        {navItems.map((item) => {
          const isActive = location === item.href || location.startsWith(`${item.href}/`);
          return (
            <Link key={item.href} href={item.href} onClick={() => setMobileOpen(false)}>
              <span className={clsx(
                "flex items-center gap-3 px-4 py-3 rounded-xl font-medium transition-all duration-200 cursor-pointer",
                isActive 
                  ? "bg-sidebar-primary text-sidebar-primary-foreground shadow-md shadow-primary/20" 
                  : "text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground"
              )}>
                <item.icon className={clsx("w-5 h-5", isActive ? "text-white" : "text-sidebar-foreground/50")} />
                <span className="flex-1">{item.title}</span>
                {item.badge ? (
                  <span className="ml-auto inline-flex items-center justify-center min-w-5 h-5 px-1.5 rounded-full bg-rose-500 text-white text-xs font-bold">
                    {item.badge}
                  </span>
                ) : null}
              </span>
            </Link>
          );
        })}
      </div>
      <div className="p-4 border-t border-sidebar-border bg-sidebar-accent/20">
        <div className="flex items-center gap-3 px-4 py-3">
          <div className="w-10 h-10 rounded-full bg-sidebar-primary/20 flex items-center justify-center text-sidebar-primary font-bold">
            {user?.name.charAt(0).toUpperCase()}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-sidebar-foreground truncate">{user?.name}</p>
            <p className="text-xs text-sidebar-foreground/50 truncate capitalize">{user?.role.replace('_', ' ')}</p>
          </div>
        </div>
        <Button 
          onClick={logout} 
          variant="ghost" 
          className="w-full mt-2 justify-start text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground"
        >
          <LogOut className="w-4 h-4 mr-3" />
          Sign Out
        </Button>
      </div>
    </>
  );

  return (
    <div className="flex h-screen overflow-hidden bg-slate-50/50">
      {/* Desktop Sidebar */}
      <AnimatePresence initial={false}>
        {!sidebarHidden && (
          <motion.aside
            initial={{ width: 0, opacity: 0 }}
            animate={{ width: 288, opacity: 1 }}
            exit={{ width: 0, opacity: 0 }}
            transition={{ type: "spring", bounce: 0, duration: 0.35 }}
            className="hidden md:flex flex-col bg-sidebar border-r border-sidebar-border shadow-2xl shadow-sidebar/10 relative z-20 overflow-hidden"
          >
            <div className="w-72 flex flex-col h-full">
              <SidebarContent onHide={() => setSidebarHidden(true)} />
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* Show side panel button (desktop, when hidden) */}
      {sidebarHidden && (
        <Button
          variant="outline"
          size="icon"
          onClick={() => setSidebarHidden(false)}
          title="Show side panel"
          aria-label="Show side panel"
          className="hidden md:flex fixed top-4 left-4 z-30 shadow-md bg-card"
        >
          <PanelLeft className="w-5 h-5" />
        </Button>
      )}

      {/* Mobile Sidebar */}
      <AnimatePresence>
        {mobileOpen && (
          <>
            <motion.div 
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              onClick={() => setMobileOpen(false)}
              className="fixed inset-0 bg-sidebar/80 backdrop-blur-sm z-40 md:hidden"
            />
            <motion.aside 
              initial={{ x: "-100%" }} animate={{ x: 0 }} exit={{ x: "-100%" }}
              transition={{ type: "spring", bounce: 0, duration: 0.4 }}
              className="fixed inset-y-0 left-0 w-72 bg-sidebar border-r border-sidebar-border z-50 flex flex-col md:hidden shadow-2xl"
            >
              <SidebarContent />
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* Main Content */}
      <main className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Mobile Header */}
        <header className="md:hidden h-16 bg-card border-b border-border flex items-center px-4 justify-between sticky top-0 z-30">
          <div className="flex items-center gap-3">
            <ShieldCheck className="w-6 h-6 text-primary" />
            <span className="font-display font-bold text-lg text-foreground">AIPL</span>
          </div>
          <Button variant="ghost" size="icon" onClick={() => setMobileOpen(true)}>
            <Menu className="w-6 h-6" />
          </Button>
        </header>

        {/* Page Content */}
        <div className={clsx(
          "flex-1 overflow-auto p-4 md:p-8",
          sidebarHidden && "md:pl-20"
        )}>
          <div className="max-w-6xl mx-auto h-full w-full">
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3 }}
            >
              {children}
            </motion.div>
          </div>
        </div>
      </main>
    </div>
  );
}
