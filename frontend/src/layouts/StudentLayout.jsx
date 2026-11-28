import { BookOpen, ClipboardList, LayoutDashboard, MailPlus, User } from 'lucide-react';
import AppShell from './AppShell';

const NAV = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/courses', label: 'Courses', icon: BookOpen },
  { to: '/assignments', label: 'Assignments', icon: ClipboardList },
  { to: '/invitations', label: 'Invitations', icon: MailPlus },
  { to: '/profile', label: 'Profile', icon: User },
];
export default function StudentLayout() { return <AppShell nav={NAV} />; }
