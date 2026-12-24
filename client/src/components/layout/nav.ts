import {
  Archive, Dashboard, DataBase, Flash, FolderOpen, Folders, RecentlyViewed, Settings, Time, TreeViewAlt, FlowConnection,
  type CarbonIconType,
} from '@carbon/icons-react';
import { isAdminUser, isSuperAdmin, type CurrentUser } from '../../lib/currentUser';

export interface NavItem { path: string; label: string; icon: CarbonIconType }
export interface NavPlace { id: string; label: string; icon: CarbonIconType; items: NavItem[] }

export const SETTINGS_PAGES = [
  { id: 'general', label: 'General', superOnly: false },
  { id: 'execution', label: 'Execution', superOnly: false },
  { id: 'security', label: 'Security', superOnly: false },
  { id: 'tenants', label: 'Tenants', superOnly: true },
  { id: 'users', label: 'Users', superOnly: true },
  { id: 'groups', label: 'Groups', superOnly: true },
  { id: 'config', label: 'Configuration', superOnly: true },
  { id: 'system', label: 'System info', superOnly: true },
];

/** Every place of the menu the user may open. The one list behind the side menu, the phone's sheet and search. */
export function navPlaces(user: CurrentUser | null): NavPlace[] {
  const places: NavPlace[] = [
    {
      id: 'workflows', label: 'Workflows', icon: FlowConnection, items: [
        { path: '/dashboard', label: 'Dashboard', icon: Dashboard },
        { path: '/projects', label: 'Projects', icon: FolderOpen },
        { path: '/executions', label: 'Executions', icon: RecentlyViewed },
        { path: '/schedulers', label: 'Schedulers', icon: Time },
        { path: '/tasks', label: 'Run Flow', icon: Flash },
      ],
    },
    {
      id: 'data', label: 'Data', icon: DataBase, items: [
        { path: '/baskets', label: 'Baskets', icon: Folders },
        { path: '/file-explorer', label: 'File Explorer', icon: TreeViewAlt },
        { path: '/data-repository', label: 'Repository', icon: Archive },
      ],
    },
  ];
  if (isAdminUser(user)) {
    places.push({
      id: 'settings', label: 'Settings', icon: Settings,
      items: SETTINGS_PAGES.filter((p) => !p.superOnly || isSuperAdmin(user))
        .map((p) => ({ path: `/settings/${p.id}`, label: p.label, icon: Settings })),
    });
  }
  return places;
}

export const isAt = (pathname: string, path: string) => pathname === path || pathname.startsWith(`${path}/`);
