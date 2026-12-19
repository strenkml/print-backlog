"use client";

import { useState } from "react";
import {
  createUserAction,
  deleteUserAction,
  resetPasswordAction,
  setBannedAction,
  setRoleAction,
  updatePermissionsAction,
} from "@/app/(app)/admin/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatBytes } from "@/lib/format";
import type { Permissions } from "@/server/authz";
import type { UserRow } from "@/server/services/users";
import { useRun } from "./use-run";

const PERMISSION_LABELS: { key: keyof Permissions; label: string }[] = [
  { key: "canCreate", label: "Add prints" },
  { key: "canEditOwn", label: "Edit own prints" },
  { key: "canDeleteOwn", label: "Delete own prints" },
  { key: "canMove", label: "Move cards on the board" },
  { key: "canComment", label: "Comment" },
  { key: "canViewAll", label: "See everyone's prints" },
];

function UserCard({ u, isSelf }: { u: UserRow; isSelf: boolean }) {
  const { run, pending } = useRun();
  const [newPassword, setNewPassword] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const isAdmin = u.role === "admin";

  return (
    <li className="space-y-3 rounded-md border border-zinc-200 bg-card p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{u.name}</span>
        <span className="text-sm text-zinc-500">@{u.username}</span>
        <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-xs">{isAdmin ? "Admin" : "Member"}</span>
        {u.pendingSetup && <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-900">Temporary password</span>}
        {u.banned && <span className="rounded bg-red-100 px-1.5 py-0.5 text-xs text-red-800">Disabled</span>}
        <span className="text-xs text-zinc-500">{u.printCount} {u.printCount === 1 ? "print" : "prints"}</span>
        <span className="text-xs text-zinc-500" title="Total size of files uploaded">{formatBytes(u.uploadedBytes)} uploaded</span>
        {!isSelf && (
          <div className="ml-auto flex flex-wrap gap-2">
            <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => setRoleAction(u.id, isAdmin ? "member" : "admin"), { ok: isAdmin ? "Now a member" : "Now an admin" })}>
              {isAdmin ? "Make member" : "Make admin"}
            </Button>
            <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => setBannedAction(u.id, !u.banned), { ok: u.banned ? "Account enabled" : "Account disabled and signed out" })}>
              {u.banned ? "Enable" : "Disable"}
            </Button>
          </div>
        )}
      </div>

      {!isAdmin && (
        <fieldset className="grid gap-1 sm:grid-cols-2" disabled={pending}>
          <legend className="mb-1 text-xs font-medium text-zinc-500">What {u.name} can do</legend>
          {PERMISSION_LABELS.map(({ key, label }) => (
            <label key={key} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={u.permissions[key]}
                onChange={(e) => run(() => updatePermissionsAction(u.id, { [key]: e.target.checked }))}
              />
              {label}
            </label>
          ))}
        </fieldset>
      )}
      {isAdmin && <p className="text-xs text-zinc-500">Admins can do everything.</p>}

      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => resetPasswordAction(u.id, newPassword), { ok: isSelf ? "Password changed. You were signed out." : "Temporary password set. They were signed out and must choose their own at next sign-in.", after: () => setNewPassword("") });
        }}
      >
        <Input
          aria-label={`${isSelf ? "New" : "Temporary"} password for ${u.username}`}
          type="password"
          autoComplete="new-password"
          placeholder={isSelf ? "New password (12+ characters)" : "Temporary password (12+ characters)"}
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          className="max-w-xs"
        />
        <Button size="sm" type="submit" variant="outline" disabled={pending || newPassword.length === 0}>
          {isSelf ? "Change password" : "Set temporary password"}
        </Button>
        {!isSelf && !confirmDelete && (
          <Button size="sm" type="button" variant="ghost" className="ml-auto text-red-700" onClick={() => setConfirmDelete(true)}>
            Delete user
          </Button>
        )}
      </form>

      {confirmDelete && (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded border border-red-200 bg-red-50 p-2 text-sm">
          <span>Permanently delete {u.name}? This cannot be undone. Users who own prints can only be disabled.</span>
          <Button size="sm" variant="destructive" disabled={pending} onClick={() => run(() => deleteUserAction(u.id), { ok: "User deleted" })}>
            Delete
          </Button>
          <Button size="sm" variant="outline" onClick={() => setConfirmDelete(false)}>
            Cancel
          </Button>
        </div>
      )}
    </li>
  );
}

export function UsersPanel({ users, currentUserId }: { users: UserRow[]; currentUserId: string }) {
  const { run, pending } = useRun();
  const [form, setForm] = useState({ username: "", name: "", password: "", role: "member" as "admin" | "member" });
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <div className="space-y-6">
      <form
        className="grid gap-2 rounded-md border border-zinc-200 bg-card p-3 sm:grid-cols-5"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => createUserAction(form), {
            ok: "User created. Share the temporary password with them.",
            after: () => setForm({ username: "", name: "", password: "", role: "member" }),
          });
        }}
      >
        <div className="sm:col-span-5">
          <h2 className="text-sm font-semibold">Add a user</h2>
          <p className="text-xs text-zinc-500">You choose a temporary password and share it with them. At first sign-in they pick their own, then get the chance to add a passkey or two-factor sign-in.</p>
        </div>
        <Input aria-label="Username" placeholder="Username" autoComplete="off" value={form.username} onChange={set("username")} />
        <Input aria-label="Display name" placeholder="Display name" autoComplete="off" value={form.name} onChange={set("name")} />
        <Input aria-label="Temporary password" type="password" placeholder="Temporary password (12+ characters)" autoComplete="new-password" value={form.password} onChange={set("password")} />
        <select aria-label="Role" className="h-9 rounded-lg border border-input bg-transparent px-2 text-sm" value={form.role} onChange={set("role")}>
          <option value="member">Member</option>
          <option value="admin">Admin</option>
        </select>
        <Button type="submit" disabled={pending || !form.username || !form.name || !form.password}>
          Create user
        </Button>
      </form>
      <ul className="space-y-3">
        {users.map((u) => (
          <UserCard key={u.id} u={u} isSelf={u.id === currentUserId} />
        ))}
      </ul>
    </div>
  );
}
