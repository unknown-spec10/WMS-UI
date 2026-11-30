import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  createUser,
  deleteUser,
  errorMessage,
  listUsers,
  updateUser,
} from '../api/service';
import { useAuth } from '../context/AuthContext';
import { useDialogA11y } from '../hooks/useDialogA11y';
import type { CreateUserPayload, Role, UserPayload } from '../api/types';

const ROLES: Role[] = ['AUDITOR', 'TECHNICIAN', 'ADMIN'];

function formatJoined(value?: string): string {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString();
}

export function UsersPage() {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState<UserPayload[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const loadSeqRef = useRef(0);

  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const createBusyRef = useRef(false);
  const [newUser, setNewUser] = useState<CreateUserPayload>({
    username: '',
    password: '',
    role: 'TECHNICIAN',
  });

  const [resetTarget, setResetTarget] = useState<UserPayload | null>(null);
  const [resetting, setResetting] = useState(false);
  const resetBusyRef = useRef(false);
  const [newPassword, setNewPassword] = useState('');
  const [resetError, setResetError] = useState<string | null>(null);

  const closeResetDialog = () => {
    if (resetBusyRef.current) return;
    setResetTarget(null);
    setResetError(null);
    setNewPassword('');
  };

  const closeCreateDialog = () => {
    if (!createBusyRef.current) setCreateOpen(false);
  };

  const createDialogRef = useDialogA11y<HTMLFormElement>(
    closeCreateDialog,
    'input, select',
    createOpen,
  );
  const resetDialogRef = useDialogA11y<HTMLFormElement>(
    closeResetDialog,
    'input',
    Boolean(resetTarget),
  );

  const load = useCallback(async () => {
    const sequence = ++loadSeqRef.current;
    try {
      const nextUsers = await listUsers();
      if (sequence !== loadSeqRef.current) return;
      setUsers(nextUsers);
    } catch (caught) {
      if (sequence !== loadSeqRef.current) return;
      setError(errorMessage(caught));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const runAction = async (id: number, action: () => Promise<unknown>, success: string) => {
    setBusyId(id);
    setError(null);
    try {
      await action();
      await load();
      setBanner(success);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusyId(null);
    }
  };

  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (createBusyRef.current) return;
    createBusyRef.current = true;
    setCreating(true);
    setError(null);
    const submittedUser = newUser;
    try {
      await createUser(submittedUser);
      setCreateOpen(false);
      setNewUser({ username: '', password: '', role: 'TECHNICIAN' });
      setBanner(`User ${submittedUser.username} created.`);
      await load();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      createBusyRef.current = false;
      setCreating(false);
    }
  };

  const handleResetPassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (resetBusyRef.current || !resetTarget) return;
    const target = resetTarget;
    const submittedPassword = newPassword;
    resetBusyRef.current = true;
    setResetting(true);
    setResetError(null);
    setBusyId(target.id);
    try {
      await updateUser(target.id, { password: submittedPassword });
      await load();
      setBanner(`Password reset for ${target.username}.`);
      resetBusyRef.current = false;
      setResetting(false);
      closeResetDialog();
    } catch (caught) {
      // Keep the dialog and the typed value so the admin can correct it.
      setResetError(errorMessage(caught));
    } finally {
      resetBusyRef.current = false;
      setResetting(false);
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            User Management
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Create accounts and manage roles, passwords and access.
          </p>
        </div>
        <button
          type="button"
          className="btn-primary"
          onClick={() => setCreateOpen(true)}
          disabled={creating}
          data-testid="create-user-button"
        >
          + Create User
        </button>
      </div>

      {banner && (
        <div
          role="status"
          data-testid="users-banner"
          className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
        >
          {banner}
        </div>
      )}
      {error && (
        <div className="error-box" role="alert" data-testid="users-error">
          {error}
        </div>
      )}

      <section className="card overflow-hidden">
        <div className="overflow-x-auto" data-testid="users-table">
          <table className="w-full min-w-[760px] border-collapse">
            <thead>
              <tr>
                <th className="table-th">Username</th>
                <th className="table-th">Role</th>
                <th className="table-th">Status</th>
                <th className="table-th">Date joined</th>
                <th className="table-th">Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.map((target) => {
                const isSelf = target.id === currentUser?.id;
                return (
                  <tr key={target.id} data-testid={`user-row-${target.username}`}>
                    <td className="table-td font-semibold text-slate-900">
                      {target.username}
                      {isSelf && (
                        <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
                          you
                        </span>
                      )}
                    </td>
                    <td className="table-td">
                      <select
                        className="rounded-md border border-slate-300 bg-white px-2 py-1 text-sm disabled:bg-slate-100 disabled:text-slate-400"
                        value={target.role}
                        disabled={isSelf || busyId === target.id}
                        onChange={(event) =>
                          void runAction(
                            target.id,
                            () =>
                              updateUser(target.id, {
                                role: event.target.value as Role,
                              }),
                            `Role updated for ${target.username}.`,
                          )
                        }
                        aria-label={`Role for ${target.username}`}
                        data-testid={`role-select-${target.id}`}
                      >
                        {ROLES.map((role) => (
                          <option key={role} value={role}>
                            {role}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="table-td">
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                          target.is_active
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-slate-200 text-slate-600'
                        }`}
                        data-testid={`user-status-${target.username}`}
                      >
                        {target.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="table-td">{formatJoined(target.date_joined)}</td>
                    <td className="table-td">
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          className="btn-secondary px-2.5 py-1 text-xs"
                          onClick={() => {
                            setResetTarget(target);
                            setResetError(null);
                            setNewPassword('');
                          }}
                          disabled={busyId === target.id}
                          data-testid={`reset-password-${target.id}`}
                        >
                          Reset password
                        </button>
                        {target.is_active ? (
                          <button
                            type="button"
                            className="btn-danger px-2.5 py-1 text-xs"
                            onClick={() =>
                              void runAction(
                                target.id,
                                () => deleteUser(target.id),
                                `Access removed for ${target.username}.`,
                              )
                            }
                            disabled={isSelf || busyId === target.id}
                            data-testid={`remove-user-${target.id}`}
                          >
                            Remove Access
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn-secondary px-2.5 py-1 text-xs"
                            onClick={() =>
                              void runAction(
                                target.id,
                                () => updateUser(target.id, { is_active: true }),
                                `Access restored for ${target.username}.`,
                              )
                            }
                            disabled={busyId === target.id}
                            data-testid={`reactivate-user-${target.id}`}
                          >
                            Reactivate
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            ref={createDialogRef}
            onSubmit={handleCreate}
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-user-title"
            className="card max-h-[92vh] w-full max-w-md overflow-y-auto"
            data-testid="create-user-modal"
          >
            <div className="border-b border-slate-200 px-5 py-4">
              <h2 id="create-user-title" className="text-lg font-bold text-slate-900">
                Create user
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                The account is active immediately.
              </p>
            </div>
            <div className="space-y-4 px-5 py-5">
              <div>
                <label className="label" htmlFor="new-username">Username</label>
                <input
                  id="new-username"
                  className="input"
                  value={newUser.username}
                  onChange={(event) =>
                    setNewUser((current) => ({ ...current, username: event.target.value }))
                  }
                  disabled={creating}
                  required
                  data-testid="new-username"
                />
              </div>
              <div>
                <label className="label" htmlFor="new-password">Password</label>
                <input
                  id="new-password"
                  type="password"
                  className="input"
                  value={newUser.password}
                  onChange={(event) =>
                    setNewUser((current) => ({ ...current, password: event.target.value }))
                  }
                  disabled={creating}
                  required
                  data-testid="new-password"
                />
              </div>
              <div>
                <label className="label" htmlFor="new-role">Role</label>
                <select
                  id="new-role"
                  className="input"
                  value={newUser.role}
                  disabled={creating}
                  onChange={(event) =>
                    setNewUser((current) => ({
                      ...current,
                      role: event.target.value as Role,
                    }))
                  }
                  data-testid="new-role"
                >
                  {ROLES.map((role) => (
                    <option key={role} value={role}>{role}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-4">
              <button
                type="button"
                className="btn-secondary"
                onClick={closeCreateDialog}
                disabled={creating}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn-primary"
                disabled={creating}
                data-testid="submit-create-user"
              >
                {creating ? 'Creating…' : 'Create User'}
              </button>
            </div>
          </form>
        </div>
      )}

      {resetTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            ref={resetDialogRef}
            onSubmit={handleResetPassword}
            role="dialog"
            aria-modal="true"
            aria-labelledby="reset-password-title"
            className="card max-h-[92vh] w-full max-w-md overflow-y-auto"
            data-testid="reset-password-modal"
          >
            <div className="border-b border-slate-200 px-5 py-4">
              <h2 id="reset-password-title" className="text-lg font-bold text-slate-900">
                Reset password · {resetTarget.username}
              </h2>
            </div>
            <div className="px-5 py-5">
              <label className="label" htmlFor="reset-password-input">New password</label>
              <input
                id="reset-password-input"
                type="password"
                className="input"
                value={newPassword}
                onChange={(event) => {
                  setNewPassword(event.target.value);
                  setResetError(null);
                }}
                disabled={resetting}
                required
                data-testid="reset-password-input"
              />
              {resetError && (
                <div
                  className="error-box mt-3"
                  role="alert"
                  data-testid="reset-password-error"
                >
                  {resetError}
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-4">
              <button
                type="button"
                className="btn-secondary"
                onClick={closeResetDialog}
                disabled={resetting}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn-primary"
                disabled={resetting}
                data-testid="submit-reset-password"
              >
                {resetting ? 'Saving…' : 'Save password'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
