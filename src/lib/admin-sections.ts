import {
  BadgeCheck,
  ChartNoAxesColumn,
  Library,
  BookOpen,
  Bot,
  Building2,
  FileText,
  Gamepad2,
  LayoutDashboard,
  Route,
  ShieldCheck,
  Settings,
  Sparkles,
  Star,
  Trophy,
  Users,
} from 'lucide-react';

type NavItem = {
  name: string;
  href: string;
  collection?: string;
  icon: React.ComponentType<{ className?: string }>;
};

export const adminGroups: Array<{ label: string; items: NavItem[] }> = [
  {
    label: 'Workspace',
    items: [
      { name: 'Overview', href: '/admin', icon: LayoutDashboard },
      { name: 'Analytics', href: '/admin/analytics', icon: ChartNoAxesColumn },
      { name: 'Admin assistant', href: '/admin/assistant', icon: Bot },
    ],
  },
  {
    label: 'Content',
    items: [
      { name: 'Stories', href: '/admin/stories', collection: 'stories', icon: BookOpen },
      { name: 'Good reads', href: '/admin/good-reads', collection: 'good_reads', icon: FileText },
      { name: 'Sparks', href: '/admin/sparks', collection: 'sparks', icon: Sparkles },
      { name: 'Challenges', href: '/admin/challenges', collection: 'challenges', icon: Trophy },
      { name: 'Games', href: '/admin/games', collection: 'game_instances', icon: Gamepad2 },
      { name: 'Game templates', href: '/admin/game-templates', collection: 'game_templates', icon: Gamepad2 },
    ],
  },
  {
    label: 'Catalogues',
    items: [
      { name: 'Resources', href: '/admin/resources', icon: Library },
      { name: 'Colleges', href: '/admin/colleges', icon: Building2 },
    ],
  },
  {
    label: 'Guidance',
    items: [
      { name: 'MVP readiness', href: '/admin/mvp-readiness', icon: ShieldCheck },
      { name: 'Career revisions', href: '/admin/career-revisions', icon: BadgeCheck },
      { name: 'Dream careers', href: '/admin/dream-careers', collection: 'dream_careers', icon: Star },
      { name: 'Assessment definitions', href: '/admin/assessment-definitions', collection: 'assessment_definitions', icon: FileText },
      { name: 'Future directions', href: '/admin/future-directions', collection: 'future_directions', icon: Route },
      { name: 'Direction amendments', href: '/admin/direction-amendments', icon: ShieldCheck },
      { name: 'Phase 1 review', href: '/admin/dream-career-phase1-review', icon: ShieldCheck },
      { name: 'Career sources', href: '/admin/career-sources', collection: 'career_sources', icon: BadgeCheck },
    ],
  },
  {
    label: 'System',
    items: [
      { name: 'Users', href: '/admin/users', icon: Users },
      { name: 'Settings', href: '/admin/settings', icon: Settings },
    ],
  },
];
