"use client";
import Link from "next/link";
import { usePageTitle } from "@/lib/use-page-title";
import { useState } from "react";
import AppHeader from "@/components/AppHeader";
import AdminTabs from "@/components/AdminTabs";
import { apiFetch } from "@/lib/api";
import { useResource } from "@/lib/use-resource";
import { EmptyState, ErrorState, ListSkeleton, SlowNote, TopProgress } from "@/components/ui";
import { Dialog } from "@/components/Dialog";
import { fmtCount } from "@/lib/format";

type U = { id: string; name: string; fileNumber: string; role: "ADMIN" | "ENGINEER"; active: boolean; mustChangePassword: boolean; lastLoginAt: string | null };

// A readable temporary password with no look-alike characters.
const generate = () => {
  const chars = "abcdefghjkmnpqrstuvwxyz23456789";
  return Array.from(crypto.getRandomValues(new Uint32Array(10)), (x) => chars[x % chars.length]).join("");
};
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "never");

// Admin: create accounts, change roles, disable people who leave, reset passwords.
export default function Users() {
  usePageTitle("Users");
  const [name, setName] = useState("");
  const [fileNumber, setFileNumber] = useState("");
  const [role, setRole] = useState<"ENGINEER" | "ADMIN">("ENGINEER");
  // No password exists until the person does: it is generated on demand, once a
  // name and file number are in, never pre-filled for nobody.
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [editing, setEditing] = useState<U | null>(null);
  const [editName, setEditName] = useState("");
  const [editFile, setEditFile] = useState("");
  const [resetting, setResetting] = useState<U | null>(null);
  const [resetPw, setResetPw] = useState("");
  const [showResetPw, setShowResetPw] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const res = useResource(async () => {
    const r = await apiFetch("/api/users");
    if (!r.ok) throw new Error(r.status === 403 ? "You do not have admin access." : `Could not load users (${r.status}).`);
    return (await r.json()) as { users: U[]; meId: string };
  }, () => null);
  const users = res.data?.users ?? [];
  const meId = res.data?.meId ?? "";
  const reload = res.reload;

  const call = async (url: string, method: string, body: unknown) => {
    const res = await apiFetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const j = res ? ((await res.json().catch(() => ({}))) as { error?: string }) : {};
    return { ok: !!res?.ok, error: res ? j.error ?? "Something went wrong" : "No connection. Try again." };
  };

  const add = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setMsg(null);
    const r = await call("/api/users", "POST", { name, fileNumber, role, password });
    setBusy(false);
    if (r.ok) {
      setMsg({ ok: true, text: `Account created for file number ${fileNumber.trim().toUpperCase()}. Give them this temporary password privately: ${password}. They will choose their own at first sign-in.` });
      setName(""); setFileNumber(""); setRole("ENGINEER"); setPassword(""); setShowPw(false); reload();
    } else setMsg({ ok: false, text: r.error });
  };

  const patch = async (u: U, body: object, done?: string) => {
    const r = await call(`/api/users/${u.id}`, "PATCH", body);
    setMsg(r.ok ? (done ? { ok: true, text: done } : null) : { ok: false, text: r.error });
    if (r.ok) reload();
  };

  const openEdit = (u: U) => { setEditing(u); setEditName(u.name); setEditFile(u.fileNumber); };
  const submitEdit = async () => {
    if (!editing) return;
    const body: { name?: string; fileNumber?: string } = {};
    if (editName.trim() && editName.trim() !== editing.name) body.name = editName.trim();
    if (editFile.trim() && editFile.trim().toUpperCase() !== editing.fileNumber.toUpperCase()) body.fileNumber = editFile.trim();
    setEditing(null);
    if (Object.keys(body).length) await patch(editing, body, `Updated ${editName.trim() || editing.name}. If their file number changed, they sign in with the new one.`);
  };
  const openReset = (u: U) => { setResetting(u); setResetPw(generate()); setShowResetPw(false); };
  const submitReset = async () => {
    if (!resetting || resetPw.length < 8) return;
    const u = resetting, pw = resetPw;
    setResetting(null); setResetPw("");
    await patch(u, { password: pw }, `Password reset for file number ${u.fileNumber}. Give them this temporary password privately: ${pw}`);
  };
  const personReady = name.trim().length > 0 && fileNumber.trim().length > 0;

  return (
    <>
      <AppHeader title="Manage" back />
      <main>
        <TopProgress active={res.refreshing && !!res.data} />
        <div className="pagehead">
          <span className="eyebrow">Administration</span>
          <h1 className="pagetitle">Users</h1>
          <p className="pagesub">Create accounts, change roles, disable people who leave, and reset passwords. People sign in with their file number.</p>
        </div>
        <AdminTabs active="users" />
        <form className="card form" onSubmit={add}>
          <div className="cardhead">
            <h2 className="h2">Add a user</h2>
            <p className="note">They sign in with the temporary password, then choose their own.</p>
          </div>
          <label className="field">Full name<input value={name} onChange={(e) => setName(e.target.value)} required /></label>
          <label className="field">File number
            <input value={fileNumber} autoCapitalize="characters" spellCheck={false} placeholder="e.g. 10234" onChange={(e) => setFileNumber(e.target.value)} required />
            <span className="note">The company file number they sign in with — usually digits, like 10234.</span>
          </label>
          <div className="row">
            <label className="field">Role
              <select value={role} onChange={(e) => setRole(e.target.value as "ENGINEER" | "ADMIN")}>
                <option value="ENGINEER">Engineer (find cables)</option>
                <option value="ADMIN">Administrator (also manage)</option>
              </select>
            </label>
            <label className="field">Temporary password
              <span className="passrow">
                <input type={showPw ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} required autoComplete="off"
                  placeholder={personReady ? "Generate one, or type your own" : "Enter name and file number first"} disabled={!personReady} />
                <button type="button" className="btn sm" disabled={!personReady} onClick={() => { setPassword(generate()); setShowPw(true); }}>Generate</button>
                <button type="button" className="btn sm" disabled={!password} onClick={() => navigator.clipboard?.writeText(password).catch(() => {})}>Copy</button>
                <button type="button" className="btn sm" disabled={!password} onClick={() => setShowPw((v) => !v)} aria-label={showPw ? "Hide temporary password" : "Show temporary password"}>{showPw ? "Hide" : "Show"}</button>
              </span>
              <span className="note">Generated when you press Generate. They must change it at first sign-in.</span>
            </label>
          </div>
          <button className={`btn primary${busy ? " busy" : ""}`} type="submit" disabled={busy || !personReady || password.length < 8}>Create account</button>
        </form>
        {msg && <p role={msg.ok ? "status" : "alert"} className={msg.ok ? "banner ok" : "alert"}>{msg.text}</p>}
        <section className="list cards">
          <div className="sectionhead spanall">
            <h2 className="h2">People</h2>
            {res.data && <span className="count">{fmtCount(users.length)} {users.length === 1 ? "person" : "people"} · {fmtCount(users.filter((u) => u.role === "ADMIN").length)} {users.filter((u) => u.role === "ADMIN").length === 1 ? "admin" : "admins"} · {fmtCount(users.filter((u) => u.role === "ENGINEER").length)} {users.filter((u) => u.role === "ENGINEER").length === 1 ? "engineer" : "engineers"}</span>}
          </div>
          {!res.data && !res.error && <><ListSkeleton rows={2} /><SlowNote show={res.slow} /></>}
          {!res.data && res.error && <ErrorState message={res.error} onRetry={reload} />}
          {res.data && users.length === 0 && <EmptyState title="No users" text="Add the first person above." />}
          {users.map((u) => (
            <div key={u.id} className="item static">
              <span className="person">
                <span className="avatar-lg" aria-hidden="true">{u.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => Array.from(w)[0].toUpperCase()).join("") || "?"}</span>
                <span className="who2">
                  <b>{u.name}{u.id === meId && " (you)"}</b>
                  <span className="meta">File no. {u.fileNumber}</span>
                </span>
              </span>
              <span className="statusline">
                <span className="rolechip">{u.role === "ADMIN" ? "Administrator" : "Engineer"}</span>
                <span className={`dot${!u.active ? " off-dot" : u.mustChangePassword ? " wait-dot" : ""}`} aria-hidden="true" />
                <span className="meta">
                  {u.active ? (u.mustChangePassword ? "Has not signed in yet" : `Last sign-in ${when(u.lastLoginAt)}`) : <span className="off">Disabled</span>}
                </span>
              </span>
              <span className="actions">
                <button className="btn sm" onClick={() => openEdit(u)}>Edit</button>
                <button className="btn sm" onClick={() => openReset(u)}>Reset password</button>
                {u.id !== meId && <>
                  <button className="btn sm" onClick={() => patch(u, { role: u.role === "ADMIN" ? "ENGINEER" : "ADMIN" }, u.role === "ADMIN" ? `${u.name} is now an engineer.` : `${u.name} is now an administrator. They must sign out and sign in again to see the admin pages.`)}>{u.role === "ADMIN" ? "Make engineer" : "Make admin"}</button>
                  <span className="spacer" /><button className={`btn sm ${u.active ? "danger" : "ok"}`} onClick={() => patch(u, { active: !u.active })}>{u.active ? "Disable" : "Enable"}</button>
                </>}
              </span>
            </div>
          ))}
        </section>
      </main>
      {editing && (
        <Dialog title={`Edit ${editing.name}`} onClose={() => setEditing(null)}>
          <form className="dialogform" onSubmit={(e) => { e.preventDefault(); submitEdit(); }}>
            <label className="field">Full name<input value={editName} onChange={(e) => setEditName(e.target.value)} required /></label>
            <label className="field">File number
              <input value={editFile} autoCapitalize="characters" spellCheck={false} onChange={(e) => setEditFile(e.target.value)} required />
              <span className="note">Usually digits, like 10234. Changing it changes what they sign in with.</span>
            </label>
            <span className="actions dialogactions">
              <button type="button" className="btn" onClick={() => setEditing(null)}>Cancel</button>
              <button type="submit" className="btn primary" disabled={!editName.trim() || !editFile.trim()}>Save changes</button>
            </span>
          </form>
        </Dialog>
      )}
      {resetting && (
        <Dialog title={`Reset password for ${resetting.name}`} onClose={() => { setResetting(null); setResetPw(""); }}>
          <form className="dialogform" onSubmit={(e) => { e.preventDefault(); submitReset(); }}>
            <label className="field">New temporary password
              <span className="passrow">
                <input type={showResetPw ? "text" : "password"} value={resetPw} onChange={(e) => setResetPw(e.target.value)} minLength={8} required autoComplete="off" />
                <button type="button" className="btn sm" onClick={() => { setResetPw(generate()); setShowResetPw(true); }}>New</button>
                <button type="button" className="btn sm" disabled={!resetPw} onClick={() => navigator.clipboard?.writeText(resetPw).catch(() => {})}>Copy</button>
                <button type="button" className="btn sm" onClick={() => setShowResetPw((v) => !v)} aria-label={showResetPw ? "Hide temporary password" : "Show temporary password"}>{showResetPw ? "Hide" : "Show"}</button>
              </span>
              <span className="note">At least 8 characters. Give it to them privately; they choose their own at next sign-in.</span>
            </label>
            <span className="actions dialogactions">
              <button type="button" className="btn" onClick={() => { setResetting(null); setResetPw(""); }}>Cancel</button>
              <button type="submit" className="btn primary" disabled={resetPw.length < 8}>Reset password</button>
            </span>
          </form>
        </Dialog>
      )}
    </>
  );
}
