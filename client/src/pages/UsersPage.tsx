import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  Check,
  KeyRound,
  Loader2,
  UserPlus,
  Edit3,
  Power,
  X,
  AlertCircle,
} from 'lucide-react';
import { api } from '../services/api';
import { User, UserRole } from '../types/index';
import { useAuth } from '../context/AuthContext';

const ROLE_CARDS = [
  {
    role: 'ADMIN' as UserRole,
    title: 'Administrator',
    description: 'Full financial, operational, user security & system configuration control.',
    permissions: [
      'All Operations, Billing & Ledgers',
      'Company Settings, Bank & GST Configuration',
      'User Account Creation & Access Control',
      'Invoice Cancellation & Audit Oversight',
    ],
    badgeColor: 'bg-red-50 text-[#ED1C24] border-red-200',
  },
  {
    role: 'ACCOUNT_MANAGER' as UserRole,
    title: 'Account Manager',
    description: 'Manages billing, parties, charges, receivables & financial reports.',
    permissions: [
      'Tax Invoices, H&T, Proformo, Clearance & Credit Notes',
      'Parties Master & Charge Rates Setup',
      'Payment Register & Outstanding Ledgers',
      'Billing Reports & GST Summary Export',
    ],
    badgeColor: 'bg-blue-50 text-[#0284C7] border-blue-200',
  },
  {
    role: 'DATA_ENTRY' as UserRole,
    title: 'Data Entry Operator',
    description: 'Handles daily yard, carting, stuffing, jobs & container movements.',
    permissions: [
      'Carting & CFS Gate Operations',
      'Containers Movement & Stuffing Tracking',
      'Jobs, Shipping Bills & Exporters Updates',
      'No Access to Billing, Payments or Settings',
    ],
    badgeColor: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
];

const ASSIGNABLE_ROLES: { value: UserRole; label: string }[] = [
  { value: 'ADMIN', label: 'Administrator (ADMIN)' },
  { value: 'ACCOUNT_MANAGER', label: 'Account Manager (ACCOUNT_MANAGER)' },
  { value: 'DATA_ENTRY', label: 'Data Entry Operator (DATA_ENTRY)' },
  { value: 'ACCOUNTANT', label: 'Accountant (ACCOUNTANT)' },
  { value: 'BILLING', label: 'Billing Staff (BILLING)' },
  { value: 'OPERATIONS', label: 'Operations Staff (OPERATIONS)' },
];

export const UsersPage: React.FC = () => {
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const { user: currentUser } = useAuth();

  // Add User Modal state
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('DATA_ENTRY');
  const [newPassword, setNewPassword] = useState('');
  const [savingAdd, setSavingAdd] = useState(false);

  // Edit / Password Reset Modal state
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [editName, setEditName] = useState('');
  const [editRole, setEditRole] = useState<UserRole>('DATA_ENTRY');
  const [editPassword, setEditPassword] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const fetchUsers = async () => {
    try {
      setLoading(true);
      const data = await api.getUsers();
      setUsers(data);
    } catch (e: any) {
      setErrorMsg(e?.message || 'Failed to load user accounts.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, []);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!newName.trim() || !newEmail.trim() || newPassword.length < 8) {
      setErrorMsg('Please enter name, email, and a password of at least 8 characters.');
      return;
    }
    try {
      setSavingAdd(true);
      await api.createUser({
        name: newName.trim(),
        email: newEmail.trim().toLowerCase(),
        role: newRole,
        password: newPassword,
      });
      setIsAddOpen(false);
      setNewName('');
      setNewEmail('');
      setNewPassword('');
      setNewRole('DATA_ENTRY');
      await fetchUsers();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to create user.');
    } finally {
      setSavingAdd(false);
    }
  };

  const openEditModal = (u: User) => {
    setEditingUser(u);
    setEditName(u.name);
    setEditRole(u.role);
    setEditPassword('');
    setErrorMsg(null);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setErrorMsg(null);
    if (editPassword && editPassword.length < 8) {
      setErrorMsg('Replacement password must be at least 8 characters long.');
      return;
    }
    try {
      setSavingEdit(true);
      await api.updateUser(editingUser.id, {
        name: editName.trim(),
        role: editRole,
        ...(editPassword ? { newPassword: editPassword } : {}),
      });
      setEditingUser(null);
      setEditPassword('');
      await fetchUsers();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to update user.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleToggleActive = async (u: User) => {
    setErrorMsg(null);
    try {
      const nextActive = u.active === false;
      await api.updateUser(u.id, { active: nextActive });
      await fetchUsers();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to update user status.');
    }
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-10">
      {/* Header */}
      <div className="bg-white p-6 rounded-2xl border border-[#DCE6F1] shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-red-50 text-[#ED1C24] flex items-center justify-center border border-red-100 shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-heading font-black text-[#062746] tracking-tight">
              User Management &amp; Role Permissions
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Manage staff accounts, assign operational or financial roles, and reset passwords securely.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setErrorMsg(null);
            setIsAddOpen(true);
          }}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold bg-[#ED1C24] hover:bg-[#c91219] text-white transition-colors shadow-xs cursor-pointer shrink-0"
        >
          <UserPlus className="w-4 h-4" />
          <span>Add Staff User</span>
        </button>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button type="button" onClick={() => setErrorMsg(null)} className="text-rose-500 hover:text-rose-700">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Role Permissions Matrix (No credentials exposed) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {ROLE_CARDS.map((r) => {
          const isCurrent = currentUser?.role === r.role;
          return (
            <div
              key={r.role}
              className={`rounded-2xl border p-5 shadow-xs transition-all flex flex-col justify-between ${
                isCurrent
                  ? 'border-[#0F294A] bg-slate-50/40 ring-1 ring-[#0F294A]/15'
                  : 'border-[#DCE6F1] bg-white'
              }`}
            >
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${r.badgeColor}`}>
                    {r.role}
                  </span>
                  {isCurrent && (
                    <span className="text-[10px] font-bold text-[#0F294A] bg-slate-200/80 px-2.5 py-0.5 rounded-full uppercase tracking-wider">
                      Your Role
                    </span>
                  )}
                </div>
                <h3 className="text-base font-bold text-[#062746]">{r.title}</h3>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">{r.description}</p>

                <div className="mt-4 space-y-2 border-t border-slate-100 pt-3">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Access Scope
                  </span>
                  {r.permissions.map((p, idx) => (
                    <div key={idx} className="flex items-start gap-2 text-xs text-slate-700">
                      <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                      <span className="leading-tight">{p}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Live System Users Table */}
      <div className="rounded-2xl border border-[#DCE6F1] bg-white p-6 shadow-sm">
        <div className="flex items-center justify-between pb-4 border-b border-[#DCE6F1]">
          <div>
            <h2 className="text-sm font-extrabold text-[#062746] uppercase">
              Registered System Users
            </h2>
            <p className="text-[11px] text-[#6F8198]">
              Active and deactivated staff logins stored in central database
            </p>
          </div>
          <span className="text-xs font-bold text-slate-600 bg-slate-100 px-2.5 py-1 rounded-lg border border-slate-200">
            {users.length} Accounts
          </span>
        </div>

        <div className="overflow-x-auto mt-4">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 text-[11px] font-bold text-[#6F8198] uppercase">
                <th className="pb-3 pl-1">Name</th>
                <th className="pb-3">Login ID / Email</th>
                <th className="pb-3">Role</th>
                <th className="pb-3">Status</th>
                <th className="pb-3">Created</th>
                <th className="pb-3 pr-1 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    <Loader2 className="w-5 h-5 animate-spin mx-auto text-blue-600 mb-1" />
                    Loading system users...
                  </td>
                </tr>
              ) : users.length > 0 ? (
                users.map((u) => {
                  const isSelf = currentUser?.id === u.id;
                  const isActive = u.active !== false;
                  return (
                    <tr key={u.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 pl-1 font-bold text-[#102B4E]">
                        {u.name}
                        {isSelf && (
                          <span className="ml-2 text-[10px] font-semibold text-blue-600">(You)</span>
                        )}
                      </td>
                      <td className="py-3 font-mono text-slate-600">{u.email}</td>
                      <td className="py-3">
                        <span
                          className={`inline-flex px-2.5 py-0.5 rounded text-[10.5px] font-bold ${
                            u.role === 'ADMIN'
                              ? 'bg-red-50 text-red-700 border border-red-200'
                              : u.role === 'ACCOUNT_MANAGER' || u.role === 'ACCOUNTANT'
                              ? 'bg-blue-50 text-blue-700 border border-blue-200'
                              : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          }`}
                        >
                          {u.role}
                        </span>
                      </td>
                      <td className="py-3">
                        <span
                          className={`inline-flex items-center gap-1.5 text-[10.5px] font-bold ${
                            isActive ? 'text-emerald-600' : 'text-slate-400'
                          }`}
                        >
                          <span
                            className={`w-2 h-2 rounded-full ${
                              isActive ? 'bg-emerald-500' : 'bg-slate-300'
                            }`}
                          />
                          {isActive ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="py-3 text-slate-400 font-mono text-[11px]">
                        {u.createdAt ? new Date(u.createdAt).toLocaleDateString('en-IN') : 'System'}
                      </td>
                      <td className="py-3 pr-1 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(u)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
                            title="Edit user role or reset password"
                          >
                            <Edit3 className="w-3 h-3" />
                            <span>Edit / Reset</span>
                          </button>
                          {!isSelf && (
                            <button
                              type="button"
                              onClick={() => handleToggleActive(u)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                                isActive
                                  ? 'border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800'
                                  : 'border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700'
                              }`}
                            >
                              <Power className="w-3 h-3" />
                              <span>{isActive ? 'Disable' : 'Enable'}</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    No users found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add User Modal */}
      {isAddOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-[#062746] flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-[#ED1C24]" />
                Add Staff Account
              </h3>
              <button type="button" onClick={() => setIsAddOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateUser} className="space-y-4 mt-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. Rajesh Kumar"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:border-[#0F294A]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Login ID / Email</label>
                <input
                  type="text"
                  required
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="e.g. rajesh@msklogisticsolution.com"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:border-[#0F294A]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Assigned Role</label>
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as UserRole)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:border-[#0F294A]"
                >
                  {ASSIGNABLE_ROLES.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Temporary Password (min. 8 characters)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Enter initial password"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:border-[#0F294A]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAddOpen(false)}
                  className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingAdd}
                  className="px-4 py-2 text-xs font-bold rounded-lg bg-[#0F294A] hover:bg-[#173963] text-white disabled:opacity-60 inline-flex items-center gap-1.5"
                >
                  {savingAdd && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Create Account</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit User / Password Reset Modal */}
      {editingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-[#062746] flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#0284C7]" />
                Update User: {editingUser.email}
              </h3>
              <button type="button" onClick={() => setEditingUser(null)} className="text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="space-y-4 mt-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:border-[#0F294A]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Role</label>
                <select
                  value={editRole}
                  disabled={editingUser.id === currentUser?.id}
                  onChange={(e) => setEditRole(e.target.value as UserRole)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:border-[#0F294A] disabled:bg-slate-100"
                >
                  {ASSIGNABLE_ROLES.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Reset Password (leave blank to keep current password)
                </label>
                <input
                  type="password"
                  minLength={8}
                  value={editPassword}
                  onChange={(e) => setEditPassword(e.target.value)}
                  placeholder="Enter new password (min. 8 chars)"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:border-[#0F294A]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="px-4 py-2 text-xs font-bold rounded-lg bg-[#0F294A] hover:bg-[#173963] text-white disabled:opacity-60 inline-flex items-center gap-1.5"
                >
                  {savingEdit && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Save Changes</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
