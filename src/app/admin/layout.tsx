'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Dialog } from 'radix-ui';
import { Bot, Menu } from 'lucide-react';

import AdminLogin, { AdminAccessRequired } from '@/components/admin/AdminLogin';
import AdminSidebar from '@/components/admin/AdminSidebar';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/context/AuthContext';
import { canManageSystem, canManageUsers, resolveAdminRole } from '@/lib/admin-access';
import { WORKSPACE_MANIFESTS } from '@/lib/workspace-manifest';

const PAGE_TITLES: Record<string, string> = {
  '/admin': 'Overview',
  '/admin/analytics': 'Analytics',
  '/admin/resources': 'Resources',
  '/admin/career-basics': 'Career catalogue replacement',
  '/admin/career-core-english': 'Core English drafts',
  '/admin/assistant': 'Admin assistant',
  '/admin/stories': 'Stories',
  '/admin/challenges': 'Challenges',
  '/admin/good-reads': 'Good reads',
  '/admin/sparks': 'Sparks',
  '/admin/games': 'Games',
  '/admin/game-templates': 'Game templates',
  '/admin/colleges': 'College catalogue',
  '/admin/mvp-readiness': 'MVP catalogue readiness',
  '/admin/career-revisions': 'Career revisions',
  '/admin/dream-careers': 'Dream careers',
  '/admin/assessment-definitions': 'Assessment definitions',
  '/admin/future-directions': 'Career directions',
  '/admin/direction-amendments': 'Direction amendments',
  '/admin/dream-career-phase1-review': 'Dream Career Phase 1 review',
  '/admin/career-sources': 'Career sources',
  '/admin/users': 'Users',
  '/admin/settings': 'Settings',
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user, userProfile, loading } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const adminRole = resolveAdminRole(userProfile);

  useEffect(() => {
    if (!mobileOpen) return;
    const desktop = window.matchMedia('(min-width: 64rem)');
    const closeOnDesktop = () => { if (desktop.matches) setMobileOpen(false); };
    desktop.addEventListener('change', closeOnDesktop);
    return () => desktop.removeEventListener('change', closeOnDesktop);
  }, [mobileOpen]);

  useEffect(() => {
    if (!loading && !user) {
      if (pathname !== WORKSPACE_MANIFESTS.admin.entryPath) {
        router.replace(WORKSPACE_MANIFESTS.admin.entryPath);
      }
      return;
    }
    if (!loading && user && !adminRole) {
      if (pathname !== WORKSPACE_MANIFESTS.admin.homePath) {
        router.replace(WORKSPACE_MANIFESTS.admin.homePath);
      }
      return;
    }
    if (!loading && user && pathname.startsWith('/admin/settings') && !canManageSystem(adminRole)) {
      router.replace('/admin');
      return;
    }
    if (!loading && user && pathname.startsWith('/admin/users') && !canManageUsers(adminRole)) {
      router.replace('/admin');
    }
  }, [adminRole, loading, pathname, router, user]);

  const redirectingNestedLogin = !loading && !user && pathname !== WORKSPACE_MANIFESTS.admin.entryPath;
  const redirectingUnauthorized = !loading && Boolean(user) && !adminRole && pathname !== WORKSPACE_MANIFESTS.admin.homePath;
  const redirectingSettings = !loading && Boolean(user) && Boolean(adminRole)
    && pathname.startsWith('/admin/settings') && !canManageSystem(adminRole);
  const redirectingUsers = !loading && Boolean(user) && Boolean(adminRole)
    && pathname.startsWith('/admin/users') && !canManageUsers(adminRole);

  if (loading || redirectingNestedLogin || redirectingUnauthorized || redirectingSettings || redirectingUsers) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-muted/30">
        <div className="flex items-center gap-3 text-sm font-medium text-muted-foreground">
          <span className="size-4 animate-spin rounded-full border-2 border-primary/20 border-t-primary" />
          {loading ? 'Checking admin access…' : !user ? 'Opening admin sign in…' : 'Opening an allowed admin page…'}
        </div>
      </div>
    );
  }

  if (!user) return <AdminLogin />;
  if (!adminRole) return <AdminAccessRequired email={user.email} />;

  const title = Object.entries(PAGE_TITLES)
    .filter(([path]) => path === '/admin' ? pathname === path : pathname.startsWith(`${path}/`) || pathname === path)
    .sort(([left], [right]) => right.length - left.length)[0]?.[1] || 'Admin';

  return (
    <div className="flex h-dvh overflow-hidden bg-muted/20">
      <AdminSidebar className="hidden shrink-0 lg:flex" />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 shrink-0 items-center gap-3 border-b bg-background/95 px-4 backdrop-blur md:px-6">
          <Dialog.Root open={mobileOpen} onOpenChange={setMobileOpen}>
            <Dialog.Trigger asChild>
              <Button aria-label="Open navigation" className="lg:hidden" size="icon" variant="ghost"><Menu /></Button>
            </Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50" />
              <Dialog.Content aria-describedby={undefined} className="fixed inset-y-0 left-0 z-50 w-[min(17rem,100vw)] shadow-xl">
                <Dialog.Title className="sr-only">Admin navigation</Dialog.Title>
                <AdminSidebar className="w-full" onClose={() => setMobileOpen(false)} onNavigate={() => setMobileOpen(false)} />
              </Dialog.Content>
            </Dialog.Portal>
          </Dialog.Root>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{pathname === '/admin/future-directions' || pathname === '/admin/dream-careers' ? 'Guidance' : title}</p>
          </div>
          {pathname !== '/admin/assistant' ? (
            <Button asChild size="sm" variant="outline">
              <Link href="/admin/assistant" aria-label="Ask admin assistant">
                <Bot />
                <span className="hidden sm:inline">Ask admin assistant</span>
              </Link>
            </Button>
          ) : null}
        </header>
        <main className="min-h-0 flex-1 overflow-y-auto">{children}</main>
      </div>
    </div>
  );
}
