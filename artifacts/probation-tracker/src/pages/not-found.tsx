import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { AlertCircle } from "lucide-react";

export default function NotFound() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 p-4">
      <AlertCircle className="w-16 h-16 text-slate-300 mb-6" />
      <h1 className="text-4xl font-display font-bold text-foreground mb-2">Page Not Found</h1>
      <p className="text-muted-foreground mb-8 text-center max-w-md">
        The page you are looking for doesn't exist or you don't have permission to view it.
      </p>
      <Link href="/dashboard">
        <Button size="lg" className="shadow-lg shadow-primary/20 rounded-xl">
          Return to Dashboard
        </Button>
      </Link>
    </div>
  );
}
