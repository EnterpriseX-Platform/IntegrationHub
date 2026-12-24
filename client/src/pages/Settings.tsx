import { useState, useEffect } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { SETTINGS_PAGES } from '../components/layout/nav';
import {      
    Users, 
  UserPlus, 
  
  Edit2,
  Trash2,
  RefreshCw,
  Copy,
  Check,
  Variable
} from 'lucide-react';
import { GroupsPanel } from '../components/access/GroupsPanel';
import { SettingsSection } from '../components/settings/SettingsSection';
import { TenantsPanel } from '../components/tenant/TenantsPanel';
import { useCurrentUser, isAdminUser, isSuperAdmin } from '../lib/currentUser';
import { AdminOnlyNotice } from '../components/access/AdminOnly';
import { Facts } from '../components/ui/Facts';
import { Button } from '../components/ui/Button';
import {
  Search as CdsSearch, TableContainer, Table, TableHead, TableRow,
  TableHeader, TableBody, TableCell, Tag, IconButton, InlineLoading,
  ComposedModal, InlineNotification, ModalHeader, ModalBody, ModalFooter, Stack, TextInput, PasswordInput,
  Select, SelectItem, Button as CdsButton,
} from '@carbon/react';

interface UserData {
  id: string;
  email: string;
  name: string;
  role: 'admin' | 'user';
  status: 'active' | 'inactive';
  createdAt: string;
  lastLogin?: string;
}

interface ConfigEntry {
  key: string;
  value: string; // '********' when isSecret (masked by the server)
  description: string | null;
  category: string;
  isSecret: boolean;
  updatedAt: string;
}

interface SystemInfo {
  database: {
    provider: string | null;
    host: string | null;
    port: number | null;
    name: string | null;
    status: 'connected' | 'disconnected';
    latencyMs: number | null;
  };
  application: {
    environment: string;
    basePath: string;
    nodeVersion: string;
  };
  server: {
    hostname: string;
    platform: string;
    uptimeSeconds: number;
    timezone: string;
  };
}

function formatUptime(seconds: number): string {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d > 0) return `${d} day${d === 1 ? '' : 's'}, ${h} hour${h === 1 ? '' : 's'}`;
  if (h > 0) return `${h} hour${h === 1 ? '' : 's'}, ${m} min`;
  return `${m} min`;
}

import { API_URL, apiFetch } from '../config/api';

declare const __APP_VERSION__: string;

/** Tenant-admins see their tenant's settings; the other tabs need a super-admin. The server checks both. */
export default function SystemSettings() {
  const user = useCurrentUser();
  if (!isAdminUser(user)) return <AdminOnlyNotice page="System Settings" />;
  return <SettingsAdmin />;
}

function SettingsAdmin() {
  const { page } = useParams();
  const [users, setUsers] = useState<UserData[]>([]);
  const [loading, setLoading] = useState(false);
  const [showAddUser, setShowAddUser] = useState(false);
  const [editingUser, setEditingUser] = useState<UserData | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  
  const [usersError, setUsersError] = useState<string | null>(null);

  // Configuration (system_configs table, read-only here)
  const [configs, setConfigs] = useState<ConfigEntry[] | null>(null);
  const [configsError, setConfigsError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // System info
  const [systemInfo, setSystemInfo] = useState<SystemInfo | null>(null);
  const [systemInfoError, setSystemInfoError] = useState<string | null>(null);
  const [systemInfoLoading, setSystemInfoLoading] = useState(false);

  const fetchSystemInfo = async () => {
    setSystemInfoLoading(true);
    setSystemInfoError(null);
    try {
      const response = await fetch(`${API_URL}/admin/system-info`);
      const data = await response.json();
      if (!data.success) throw new Error(data.error || 'Failed to load system info');
      setSystemInfo(data.data);
    } catch (error) {
      setSystemInfoError(error instanceof Error ? error.message : String(error));
    } finally {
      setSystemInfoLoading(false);
    }
  };

  // Reload every time the tab is opened, so status and uptime are current
  useEffect(() => {
    if (page === 'system') fetchSystemInfo();
  }, [page]);

  // Form states
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    password: '',
    role: 'user' as 'admin' | 'user',
    status: 'active' as 'active' | 'inactive'
  });
  const [formError, setFormError] = useState<string | null>(null);
  const closeUserForm = () => {
    setFormError(null);
    setShowAddUser(false);
    setEditingUser(null);
    setFormData({ name: '', email: '', password: '', role: 'user', status: 'active' });
  };

  const isAdmin = isSuperAdmin(useCurrentUser());
  const pages = SETTINGS_PAGES.filter((p) => isAdmin || !p.superOnly);

  // Fetch users
  useEffect(() => {
    if (isAdmin) {
      fetchUsers();
    }
  }, [isAdmin]);

  const fetchUsers = async () => {
    setUsersError(null);
    try {
      const response = await fetch(`${API_URL}/admin/users`, {
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        }
      });
      const data = await response.json();
      if (!data.success) throw new Error(data.error || 'Failed to load users');
      setUsers(data.data || []);
    } catch (error) {
      console.error('Failed to fetch users:', error);
      setUsersError(error instanceof Error ? error.message : String(error));
    }
  };

  const fetchConfigs = async () => {
    setConfigsError(null);
    try {
      const response = await fetch(`${API_URL}/admin/config`);
      const data = await response.json();
      if (!data.success) throw new Error(data.error || 'Failed to load configuration');
      setConfigs(data.data || []);
    } catch (error) {
      setConfigsError(error instanceof Error ? error.message : String(error));
    }
  };

  useEffect(() => {
    if (page === 'config') fetchConfigs();
  }, [page]);

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setLoading(true);
    try {
      const response = await fetch(`${API_URL}/admin/users`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        },
        body: JSON.stringify(formData)
      });
      
      const data = await response.json();
      if (!data.success) throw new Error(data.error || 'Could not add the user');
      closeUserForm();
      fetchUsers();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : String(error));
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setFormError(null);
    
    setLoading(true);
    try {
      const response = await apiFetch(`${API_URL}/admin/users/${editingUser.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        },
        body: JSON.stringify(formData)
      });
      
      const data = await response.json();
      if (!data.success) throw new Error(data.error || 'Could not save the user');
      closeUserForm();
      fetchUsers();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : String(error));
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteUser = async (userId: string) => {
    if (!confirm('Are you sure you want to delete this user?')) return;
    
    try {
      const response = await apiFetch(`${API_URL}/admin/users/${userId}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        }
      });
      const data = await response.json();
      if (!data.success) throw new Error(data.error || 'Could not delete the user');
      fetchUsers();
    } catch (error) {
      setUsersError(error instanceof Error ? error.message : String(error));
    }
  };

  const openEditModal = (user: UserData) => {
    setEditingUser(user);
    setFormData({
      name: user.name,
      email: user.email,
      password: '',
      role: user.role,
      status: user.status
    });
  };

  const copyToClipboard = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const filteredUsers = users.filter(u => 
    u.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    u.email.toLowerCase().includes(searchQuery.toLowerCase())
  );

  if (!pages.some((p) => p.id === page)) return <Navigate to="/settings/general" replace />;

  return (
    <div className="app-page">
      <h1>{pages.find((p) => p.id === page)?.label}</h1>

      <div>
        {/* User Management Tab */}
        {page === 'users' && (
          <div className="space-y-4">
            {/* Search and Add */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2">
              <CdsSearch
                className="flex-1 max-w-md"
                size="md"
                labelText="Search users"
                placeholder="Search users"
                value={searchQuery}
                onChange={(e: any) => setSearchQuery(e.target.value)}
                onClear={() => setSearchQuery('')}
              />
              <Button 
                onClick={() => setShowAddUser(true)} 
                size="md"
                leftIcon={<UserPlus className="h-3.5 w-3.5" />}
                className="whitespace-nowrap"
              >
                New user
              </Button>
            </div>

            {/* Users Table */}
            <div className="overflow-hidden">
              <TableContainer>
                <Table size="md" useZebraStyles={false}>
                  <TableHead>
                    <TableRow>
                      <TableHeader>User</TableHeader>
                      <TableHeader className="hidden sm:table-cell">Role</TableHeader>
                      <TableHeader>Status</TableHeader>
                      <TableHeader aria-label="Actions" />
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {filteredUsers.map((user) => (
                      <TableRow key={user.id}>
                        <TableCell>
                          <div className="flex items-center">
                            <div className="flex-shrink-0 h-7 w-7 rounded-full bg-blue-100 flex items-center justify-center">
                              <span className="text-blue-600 font-medium text-xs">
                                {user.name.split(/\s+/).filter(Boolean).slice(0, 2).map(n => Array.from(n)[0]).join('').toUpperCase()}
                              </span>
                            </div>
                            <div className="ml-2 min-w-0">
                              <div className="text-sm font-medium text-gray-900 truncate">{user.name}</div>
                              <div className="text-xs text-gray-500 truncate">{user.email}</div>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="hidden sm:table-cell">
                          <Tag size="sm" type={user.role === 'admin' ? 'blue' : 'gray'}>{user.role === 'admin' ? 'Admin' : 'User'}</Tag>
                        </TableCell>
                        <TableCell>
                          <Tag size="sm" type={user.status === 'active' ? 'green' : 'red'}>{user.status === 'active' ? 'Active' : 'Inactive'}</Tag>
                        </TableCell>
                        <TableCell className="text-right whitespace-nowrap">
                          <IconButton kind="ghost" size="sm" label="Edit" onClick={() => openEditModal(user)}>
                            <Edit2 className="w-4 h-4" />
                          </IconButton>
                          <IconButton kind="ghost" size="sm" label="Delete" onClick={() => handleDeleteUser(user.id)}>
                            <Trash2 className="w-4 h-4" />
                          </IconButton>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>

              {usersError ? (
                <div className="text-center py-8 px-4">
                  <p className="text-sm text-red-700 mb-3">Couldn't load users: {usersError}</p>
                  <Button variant="secondary" size="sm" onClick={fetchUsers} leftIcon={<RefreshCw />}>Retry</Button>
                </div>
              ) : filteredUsers.length === 0 && (
                <div className="text-center py-8">
                  <Users className="w-10 h-10 text-gray-300 mx-auto mb-3" />
                  <p className="text-gray-500 text-sm">No users found</p>
                </div>
              )}
            </div>
          </div>
        )}

        {(page === 'general' || page === 'execution' || page === 'security') && (
          <SettingsSection section={page} />
        )}
        {page === 'groups' && <GroupsPanel />}
        {page === 'tenants' && <TenantsPanel />}

        {/* Configuration Tab — the system_configs table, read-only */}
        {page === 'config' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <CdsSearch
                className="flex-1 max-w-md"
                size="md"
                labelText="Search keys"
                placeholder="Search keys"
                value={searchQuery}
                onChange={(e: any) => setSearchQuery(e.target.value)}
                onClear={() => setSearchQuery('')}
              />
              <p className="text-xs text-gray-500">Read only</p>
            </div>

            <div>
              {configsError ? (
                <div className="text-center py-8 px-4">
                  <p className="text-sm text-red-700 mb-3">Couldn't load configuration: {configsError}</p>
                  <Button variant="secondary" size="sm" onClick={fetchConfigs} leftIcon={<RefreshCw />}>Retry</Button>
                </div>
              ) : !configs ? (
                <div className="flex items-center justify-center py-8"><InlineLoading description="Loading configuration…
                " /></div>
              ) : (() => {
                const shown = configs.filter(c => !searchQuery || c.key.toLowerCase().includes(searchQuery.toLowerCase()));
                if (shown.length === 0) {
                  return (
                    <div className="text-center py-8">
                      <Variable className="w-10 h-10 text-gray-300 mx-auto mb-3" />
                      <p className="text-gray-500 text-sm">{configs.length === 0 ? 'No configuration stored yet' : 'No keys match your search'}</p>
                    </div>
                  );
                }
                return (
                  <TableContainer>
                    <Table size="md">
                      <TableHead>
                        <TableRow>
                          <TableHeader>Key</TableHeader>
                          <TableHeader>Value</TableHeader>
                          <TableHeader className="hidden sm:table-cell">Category</TableHeader>
                          <TableHeader className="hidden md:table-cell">Updated</TableHeader>
                          <TableHeader aria-label="Actions" />
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {shown.map((c) => (
                          <TableRow key={c.key}>
                            <TableCell className="align-top">
                              <div className="font-mono text-sm font-medium text-gray-900">{c.key}</div>
                              {c.description && <div className="text-xs text-gray-500 mt-0.5">{c.description}</div>}
                            </TableCell>
                            <TableCell className="align-top max-w-md">
                              {c.isSecret ? (
                                <Tag size="sm" type="warm-gray">Secret</Tag>
                              ) : (
                                <span className="font-mono text-sm text-gray-600 break-all line-clamp-2" title={c.value}>{c.value}</span>
                              )}
                            </TableCell>
                            <TableCell className="align-top whitespace-nowrap hidden sm:table-cell">{c.category}</TableCell>
                            <TableCell className="align-top whitespace-nowrap hidden md:table-cell">
                              {new Date(c.updatedAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}
                            </TableCell>
                            <TableCell className="align-top whitespace-nowrap text-right">
                              {!c.isSecret && (
                                <IconButton kind="ghost" size="sm" label={copiedKey === c.key ? 'Copied' : 'Copy value'} onClick={() => copyToClipboard(c.value, c.key)}>
                                  {copiedKey === c.key ? <Check className="w-4 h-4 text-green-600" /> : <Copy className="w-4 h-4" />}
                                </IconButton>
                              )}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </TableContainer>
                );
              })()}
            </div>
          </div>
        )}

        {/* System Information Tab */}
        {page === 'system' && !systemInfo && (
          <div>
            {systemInfoError ? (
              <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg p-4 text-sm">
                <p className="font-medium mb-1">Couldn't load system info</p>
                <p>{systemInfoError}</p>
                <Button variant="secondary" size="sm" onClick={fetchSystemInfo} leftIcon={<RefreshCw />}>Retry</Button>
              </div>
            ) : (
              <div className="flex items-center justify-center py-12"><InlineLoading description="Loading system info…
              " /></div>
            )}
          </div>
        )}
        {page === 'system' && systemInfo && (
          <div className="space-y-4">
            <div className="flex items-center justify-end gap-3 text-xs text-gray-500">
              {systemInfoError && <span className="text-red-600">Refresh failed: {systemInfoError}</span>}
              <Button variant="secondary" size="sm" onClick={fetchSystemInfo} isLoading={systemInfoLoading} leftIcon={<RefreshCw />}>Refresh</Button>
            </div>
            <section>
              <div className="app-section"><h2>Database</h2></div>
              <Facts items={[
                { label: 'State', value: systemInfo.database.status === 'connected' ? 'Connected' : 'Not connected', bad: systemInfo.database.status !== 'connected',
                  note: systemInfo.database.latencyMs !== null ? `${systemInfo.database.latencyMs} ms` : undefined },
                { label: 'Type', value: systemInfo.database.provider ?? 'Unknown' },
                { label: 'Address', value: `${systemInfo.database.host ?? '?'}:${systemInfo.database.port ?? '?'}` },
                { label: 'Name', value: systemInfo.database.name ?? 'Unknown' },
              ]} />
            </section>
            <section>
              <div className="app-section"><h2>Application</h2></div>
              <Facts items={[
                { label: 'Version', value: __APP_VERSION__ },
                { label: 'Environment', value: systemInfo.application.environment },
                { label: 'Base path', value: systemInfo.application.basePath },
                { label: 'Node.js', value: systemInfo.application.nodeVersion },
              ]} />
            </section>
            <section>
              <div className="app-section"><h2>Server</h2></div>
              <Facts items={[
                { label: 'Host', value: systemInfo.server.hostname },
                { label: 'Platform', value: systemInfo.server.platform },
                { label: 'Up for', value: formatUptime(systemInfo.server.uptimeSeconds) },
                { label: 'Time zone', value: systemInfo.server.timezone },
              ]} />
            </section>
          </div>
        )}
      </div>

      {/* Add/Edit User Modal */}
      <ComposedModal
        size="sm"
        open={showAddUser || !!editingUser}
        onClose={() => { closeUserForm(); return false; }}
      >
        <form onSubmit={editingUser ? handleUpdateUser : handleAddUser}>
          <ModalHeader title={editingUser ? 'Edit user' : 'New user'} closeModal={closeUserForm} />
          <ModalBody hasForm>
            <Stack gap={5}>
              {formError && <InlineNotification kind="error" title={formError} lowContrast hideCloseButton />}
              <TextInput
                id="user-name"
                labelText="Full Name"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                required
              />
              <TextInput
                id="user-email"
                type="email"
                labelText="Email"
                readOnly={!!editingUser}
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                required
              />
              <PasswordInput
                id="user-password"
                labelText={editingUser ? 'Password (leave blank to keep)' : 'Password'}
                value={formData.password}
                onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                autoComplete="new-password"
                {...(!editingUser && { required: true })}
              />
              <div className="grid grid-cols-2 gap-4">
                <Select
                  id="user-role"
                  labelText="Role"
                  value={formData.role}
                  onChange={(e) => setFormData({ ...formData, role: e.target.value as 'admin' | 'user' })}
                >
                  <SelectItem value="user" text="User" />
                  <SelectItem value="admin" text="Admin" />
                </Select>
                <Select
                  id="user-status"
                  labelText="Status"
                  value={formData.status}
                  onChange={(e) => setFormData({ ...formData, status: e.target.value as 'active' | 'inactive' })}
                >
                  <SelectItem value="active" text="Active" />
                  <SelectItem value="inactive" text="Inactive" />
                </Select>
              </div>
            </Stack>
          </ModalBody>
          <ModalFooter>
            <CdsButton kind="secondary" type="button" onClick={closeUserForm}>Cancel</CdsButton>
            <CdsButton kind="primary" type="submit" disabled={loading}>
              {loading ? <InlineLoading description="Saving" /> : (editingUser ? 'Update' : 'Add')}
            </CdsButton>
          </ModalFooter>
        </form>
      </ComposedModal>
    </div>
  );
}
