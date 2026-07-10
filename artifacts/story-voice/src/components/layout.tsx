import { ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { BookOpen, Users, Mic2, History } from "lucide-react";

export function Layout({ children }: { children: ReactNode }) {
  const [location] = useLocation();

  const navItems = [
    { href: "/", label: "Reader", icon: BookOpen },
    { href: "/voices", label: "Voices", icon: Mic2 },
    { href: "/characters", label: "Characters", icon: Users },
    { href: "/history", label: "History", icon: History },
  ];

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col md:flex-row dark">
      <aside className="w-full md:w-64 border-r border-border bg-sidebar shrink-0 flex flex-col h-auto md:h-screen sticky top-0">
        <div className="p-6">
          <h1 className="text-xl font-bold font-serif text-primary tracking-tight">Continuum</h1>
          <p className="text-xs text-muted-foreground mt-1">Comic Reader</p>
        </div>
        <nav className="flex-1 px-4 space-y-1">
          {navItems.map((item) => {
            const isActive = location === item.href;
            const Icon = item.icon;
            return (
              <Link key={item.href} href={item.href}>
                <div
                  className={`flex items-center gap-3 px-3 py-2 rounded-md transition-colors cursor-pointer ${
                    isActive
                      ? "bg-primary text-primary-foreground font-medium"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  }`}
                  data-testid={`nav-${item.label.toLowerCase()}`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </div>
              </Link>
            );
          })}
        </nav>
        <div className="hidden md:block px-4 pb-4">
          <div id="sidebar-reader-panel" className="space-y-3" />
        </div>
      </aside>
      <main className="flex-1 overflow-auto">
        {children}
      </main>
    </div>
  );
}
