import { useState, useEffect, useCallback } from "react";
import {
  UserPlus, Envelope, Check, X, SpinnerGap, Link, PaperPlaneTilt,
  WarningCircle, CheckCircle, Clock, Crown, Key, UserGear, Eye, GearSix,
} from "@phosphor-icons/react";
import { useNavigate } from "react-router-dom";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useNotifications } from "@/context/NotificationContext";
import { useOrg } from "@/context/OrgContext";
import { useAuth } from "@/context/AuthContext";
import { logTeamActivity } from "@/services/teamAdmin";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useStaffPhoto } from "@/hooks/useStaffPhoto";
import { initialsFrom } from "@/lib/names";
import {
  sendInvite, resendInvite, fetchPendingInvites, revokeInvite,
  type OrgInvite, type SendInviteResult,
} from "@/services/invites";

interface InviteTeamDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** The same address the invite email uses, whichever domain the workspace is open on */
function inviteUrl(token: string) {
  const base = (import.meta.env.VITE_APP_URL || `${window.location.origin}${window.location.pathname}`).replace(/\/$/, "");
  return `${base}/#/invite/${token}`;
}

const ROLE_LABEL: Record<string, string> = { owner: "Owner", admin: "Admin", agent: "Agent", viewer: "Viewer" };
const ROLE_HINT: Record<string, string> = {
  viewer: "Can view trips and itineraries, nothing else",
  agent: "Can build and edit trips and manage travellers",
  admin: "Everything an agent can, plus team and branding",
};
const ROLE_ICON: Record<string, typeof Crown> = { owner: Crown, admin: Key, agent: UserGear, viewer: Eye };
const ROLE_BADGE: Record<string, string> = {
  owner: "text-amber-600 dark:text-amber-400",
  admin: "text-foreground",
  agent: "text-muted-foreground",
  viewer: "text-muted-foreground",
};

function RoleBadge({ role }: { role: string }) {
  const Icon = ROLE_ICON[role] ?? Eye;
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-medium ${ROLE_BADGE[role] ?? ROLE_BADGE.viewer}`}>
      <Icon className="h-3.5 w-3.5" />
      {ROLE_LABEL[role] ?? role}
    </span>
  );
}

function daysUntil(iso: string): number {
  return Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000);
}

function expiryLabel(iso: string): { text: string; expired: boolean } {
  const d = daysUntil(iso);
  if (d <= 0) return { text: "Expired", expired: true };
  if (d === 1) return { text: "Expires tomorrow", expired: false };
  return { text: `Expires in ${d} days`, expired: false };
}

type LastInvite = { email: string; role: string; link: string; emailSent: boolean; emailError?: string; resent: boolean };

export function InviteTeamDialog({ open, onOpenChange }: InviteTeamDialogProps) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"admin" | "agent" | "viewer">("agent");
  const [sending, setSending] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [lastInvite, setLastInvite] = useState<LastInvite | null>(null);
  const [pendingInvites, setPendingInvites] = useState<OrgInvite[]>([]);
  const [pendingLoading, setPendingLoading] = useState(false);
  const [pendingError, setPendingError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);
  const { showToast } = useNotifications();
  const { currentOrg, orgMembers } = useOrg();
  const { user, impersonation } = useAuth();
  // Account photo, else the one on the Travellers page (directory entry or trip copy), like Settings > Team
  const staffPhoto = useStaffPhoto();
  const photoOf = (m: (typeof orgMembers)[number]) => (m.profile?.avatar && /^https?:\/\//.test(m.profile.avatar) ? m.profile.avatar : "") || staffPhoto(m.profile?.email ?? "", m.profile?.name ?? "");
  const actor = user ? { uid: user.id, name: impersonation ? `${impersonation.byName} as ${user.name}` : user.name } : null;
  const navigate = useNavigate();

  const loadPending = useCallback(async (orgId: string) => {
    setPendingLoading(true);
    setPendingError(null);
    try {
      const list = await fetchPendingInvites(orgId);
      list.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
      setPendingInvites(list);
    } catch {
      setPendingError("Couldn't load pending invites");
    } finally {
      setPendingLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open || !currentOrg) return;
    const orgId = currentOrg.id;
    const t = setTimeout(() => { void loadPending(orgId); }, 0);
    return () => clearTimeout(t);
  }, [open, currentOrg, loadPending]);

  const isValidEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
  const normalizedEmail = email.trim().toLowerCase();

  const alreadyMember = orgMembers.some(m => m.profile?.email?.toLowerCase() === normalizedEmail);

  const applyResult = (result: SendInviteResult, fallbackEmail: string, fallbackRole: string) => {
    setLastInvite({
      email: result.email || fallbackEmail,
      role: result.role || fallbackRole,
      link: result.acceptUrl || (result.inviteToken ? inviteUrl(result.inviteToken) : ""),
      emailSent: !!result.emailSent,
      emailError: result.emailError,
      resent: !!result.resent,
    });
  };

  const handleInvite = async () => {
    if (!currentOrg) { showToast("No organization selected"); return; }
    if (!isValidEmail(normalizedEmail)) { showToast("Please enter a valid email address"); return; }
    if (alreadyMember) { showToast("That person is already on your team"); return; }

    setSending(true);
    setLastInvite(null);
    try {
      const result = await sendInvite({ email: normalizedEmail, role, orgId: currentOrg.id, inviterName: user?.name || "" });
      if (!result.ok) { showToast(result.error || "Failed to send invite"); return; }
      applyResult(result, normalizedEmail, role);
      if (actor) logTeamActivity(currentOrg.id, actor, "team", `Invited ${normalizedEmail} as ${role}`);
      setEmail("");
      void loadPending(currentOrg.id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to send invite");
    } finally {
      setSending(false);
    }
  };

  const handleResend = async (invite: OrgInvite) => {
    if (!currentOrg) return;
    setBusyId(invite.id);
    try {
      const result = await resendInvite({ inviteToken: invite.token, orgId: currentOrg.id, inviterName: user?.name || "" });
      if (!result.ok) { showToast(result.error || "Couldn't resend invite"); return; }
      applyResult(result, invite.email, invite.role);
      showToast(result.emailSent ? `Invite re-sent to ${invite.email}` : "Email couldn't be sent, share the link instead");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Couldn't resend invite");
    } finally {
      setBusyId(null);
    }
  };

  const handleCopy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(key);
      showToast("Invite link copied");
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      showToast("Couldn't copy, select the link and copy it manually");
    }
  };

  const handleRevoke = async (invite: OrgInvite) => {
    if (confirmRevokeId !== invite.id) { setConfirmRevokeId(invite.id); return; }
    setBusyId(invite.id);
    try {
      await revokeInvite(invite.id);
      if (currentOrg && actor) logTeamActivity(currentOrg.id, actor, "team", `Cancelled the invite for ${invite.email}`);
      setPendingInvites(prev => prev.filter(i => i.id !== invite.id));
      if (lastInvite?.email === invite.email) setLastInvite(null);
      showToast("Invite revoked");
    } catch {
      showToast("Couldn't revoke invite");
    } finally {
      setBusyId(null);
      setConfirmRevokeId(null);
    }
  };

  const handleClose = () => {
    setEmail("");
    setLastInvite(null);
    setCopiedId(null);
    setConfirmRevokeId(null);
    onOpenChange(false);
  };

  const orgName = currentOrg?.name || "your team";
  const sectionLabel = "text-[11px] font-medium text-muted-foreground";

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) handleClose(); else onOpenChange(o); }}>
      <DialogContent
        className="dialog-mobile-full flex flex-col border-0 bg-card p-0 gap-0 overflow-hidden sm:w-[calc(100vw-2rem)] sm:max-w-xl sm:max-h-[85vh] sm:rounded-xl sm:border sm:border-border"
      >
        {/* Header */}
        <DialogHeader className="px-5 sm:px-6 pt-5 sm:pt-6 pb-4 text-left space-y-1 border-b border-border shrink-0">
          <DialogTitle className="text-[22px] leading-none font-semibold tracking-tight text-foreground">
            Invite to {orgName}
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            They get a one-click sign-in email from Dalefy. Invites expire after 7 days.
          </DialogDescription>
        </DialogHeader>

        {/* Scrollable body */}
        <div className="flex-auto min-h-0 overflow-y-auto">
          {/* ── Invite form ── */}
          <section className="px-5 sm:px-6 pt-5 pb-5 space-y-3 border-b border-border">
            <Label htmlFor="invite-email" className={sectionLabel}>Email address</Label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Envelope className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  id="invite-email"
                  type="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="colleague@company.com"
                  autoComplete="off"
                  onKeyDown={e => e.key === "Enter" && handleInvite()}
                  className="h-10 pl-10 bg-background border border-border focus-visible:border-foreground/30 focus-visible:ring-0 rounded-xl text-foreground text-sm"
                />
              </div>
              <Button
                onClick={handleInvite}
                disabled={sending || !isValidEmail(normalizedEmail) || alreadyMember}
                className="h-10 rounded-xl px-4 sm:px-5 text-sm font-medium gap-2"
              >
                {sending ? <SpinnerGap className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" weight="bold" />}
                <span className="hidden sm:inline">Send invite</span>
              </Button>
            </div>
            {alreadyMember && (
              <p className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">That person is already on your team.</p>
            )}

            {/* Role: segmented control */}
            <div className="space-y-2 pt-1">
              <div
                role="radiogroup"
                aria-label="Role"
                className="grid grid-cols-3 p-1 rounded-xl bg-secondary"
              >
                {(["viewer", "agent", "admin"] as const).map(r => {
                  const Icon = ROLE_ICON[r];
                  const active = role === r;
                  return (
                    <button
                      key={r}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setRole(r)}
                      className={`flex items-center justify-center gap-1.5 h-9 rounded-lg text-xs font-medium transition-all ${
                        active
                          ? "bg-card text-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" weight={active ? "fill" : "regular"} />
                      {ROLE_LABEL[r]}
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-muted-foreground px-1">{ROLE_HINT[role]}</p>
            </div>

            {/* Result card */}
            {lastInvite && (
              <div className={`rounded-xl overflow-hidden border ${lastInvite.emailSent ? "border-brand/30 bg-brand/6" : "border-amber-500/30 bg-amber-500/6"}`}>
                <div className="px-4 py-3.5 flex items-start gap-3">
                  {lastInvite.emailSent ? (
                    <CheckCircle className="h-5 w-5 text-brand shrink-0 mt-0.5" weight="fill" />
                  ) : (
                    <WarningCircle className="h-5 w-5 text-amber-500 shrink-0 mt-0.5" weight="fill" />
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-foreground">
                      {lastInvite.emailSent
                        ? `${lastInvite.resent ? "Sign-in email re-sent" : "Sign-in email sent"} to ${lastInvite.email}`
                        : `Invite created for ${lastInvite.email}`}
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                      {lastInvite.emailSent
                        ? <>Tell them to look for <strong className="font-semibold text-foreground">"Sign in to Dalefy"</strong> (check spam). They'll join as {ROLE_LABEL[lastInvite.role] ?? lastInvite.role}. You can also share the link below.</>
                        : <>We couldn't send the email{lastInvite.emailError ? ` (${lastInvite.emailError})` : ""}. Share this link with them instead.</>}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  className="w-full px-4 py-2.5 flex items-center gap-2 border-t border-black/6 dark:border-white/6 hover:bg-black/3 dark:hover:bg-white/3 transition-colors text-left"
                  onClick={() => handleCopy("last", lastInvite.link)}
                >
                  <Link className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  <span className="text-[10px] font-mono text-muted-foreground truncate flex-1">{lastInvite.link}</span>
                  <span className={`text-[11px] font-medium shrink-0 ${copiedId === "last" ? "text-brand" : "text-muted-foreground"}`}>
                    {copiedId === "last" ? "Copied" : "Copy link"}
                  </span>
                </button>
              </div>
            )}
          </section>

          {/* ── Pending ── */}
          <section className="px-5 sm:px-6 py-5 space-y-2.5 border-b border-border">
            <div className="flex items-center justify-between">
              <span className={sectionLabel}>Pending invites</span>
              {pendingInvites.length > 0 && (
                <span className="text-[10px] font-bold tabular-nums text-muted-foreground">{pendingInvites.length}</span>
              )}
            </div>
            {pendingLoading && pendingInvites.length === 0 && (
              <div className="space-y-2">
                {[0, 1].map(i => <div key={i} className="h-[54px] rounded-xl bg-card animate-pulse" />)}
              </div>
            )}
            {pendingError && <p className="text-xs text-red-500">{pendingError}</p>}
            {!pendingLoading && !pendingError && pendingInvites.length === 0 && (
              <p className="text-xs text-muted-foreground">Nobody's waiting to join. Invites you send will show up here.</p>
            )}
            {pendingInvites.map(invite => {
              const isCopied = copiedId === invite.id;
              const link = inviteUrl(invite.token);
              const exp = expiryLabel(invite.expiresAt);
              const isBusy = busyId === invite.id;
              const confirming = confirmRevokeId === invite.id;
              return (
                <div key={invite.id} className="flex items-center gap-3 bg-background border border-border rounded-xl pl-3 pr-2 py-2.5">
                  <div className={`h-9 w-9 rounded-full flex items-center justify-center shrink-0 ${exp.expired ? "bg-amber-500/10 text-amber-600 dark:text-amber-400" : "bg-secondary text-muted-foreground"}`}>
                    {exp.expired ? <Clock className="h-4 w-4" weight="bold" /> : <Envelope className="h-4 w-4" weight="bold" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-foreground truncate leading-tight">{invite.email}</p>
                    <div className="flex items-center gap-1.5 mt-1 min-w-0">
                      <RoleBadge role={invite.role} />
                      <span className={`text-[10px] truncate ${exp.expired ? "text-amber-500 font-semibold" : "text-muted-foreground"}`}>
                        {exp.text}{invite.inviterName ? ` · by ${invite.inviterName}` : ""}
                      </span>
                    </div>
                  </div>
                  {confirming ? (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleRevoke(invite)}
                        disabled={isBusy}
                        className="h-8 px-3 rounded-lg bg-red-500 text-white text-xs font-medium"
                      >
                        {isBusy ? <SpinnerGap className="h-3.5 w-3.5 animate-spin" /> : "Revoke"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmRevokeId(null)}
                        className="h-8 px-2.5 rounded-lg text-xs font-medium text-muted-foreground hover:bg-secondary"
                      >
                        Keep
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1 shrink-0">
                      <IconButton onClick={() => handleResend(invite)} disabled={isBusy} label={exp.expired ? "Expired, revoke and re-invite" : "Resend email"}>
                        {isBusy ? <SpinnerGap className="h-3.5 w-3.5 animate-spin" /> : <PaperPlaneTilt className="h-3.5 w-3.5" />}
                      </IconButton>
                      <IconButton onClick={() => handleCopy(invite.id, link)} label="Copy invite link">
                        {isCopied ? <Check className="h-3.5 w-3.5 text-brand" weight="bold" /> : <Link className="h-3.5 w-3.5" />}
                      </IconButton>
                      <IconButton onClick={() => handleRevoke(invite)} label="Revoke invite" danger>
                        <X className="h-3.5 w-3.5" />
                      </IconButton>
                    </div>
                  )}
                </div>
              );
            })}
          </section>

          {/* ── Team ── */}
          <section className="px-5 sm:px-6 py-5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className={sectionLabel}>Team</span>
              <span className="text-[10px] font-bold tabular-nums text-muted-foreground">{orgMembers.length}</span>
            </div>
            {orgMembers.length === 0 && (
              <p className="text-xs text-muted-foreground">Just you so far.</p>
            )}
            {orgMembers.length > 0 && <div className="rounded-xl bg-background border border-border divide-y divide-border">
              {orgMembers.map(m => {
                const isYou = m.userId === user?.id;
                return (
                  <div key={m.id} className="flex items-center gap-3 px-3 py-2.5">
                    <Avatar className="h-9 w-9 shrink-0">
                      {photoOf(m) && <AvatarImage src={photoOf(m)} alt="" />}
                      <AvatarFallback className="text-[11px] font-semibold">{m.profile?.initials || initialsFrom(m.profile?.name || "") || m.userId.slice(0, 2).toUpperCase()}</AvatarFallback>
                    </Avatar>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-foreground truncate leading-tight">
                        {m.profile?.name || "Team member"}
                        {isYou && <span className="ml-1.5 text-[10px] font-semibold text-muted-foreground">(you)</span>}
                      </p>
                      <p className="text-xs text-muted-foreground truncate mt-0.5">{m.profile?.email || "\u00a0"}</p>
                    </div>
                    <RoleBadge role={m.role} />
                  </div>
                );
              })}
            </div>}
          </section>
        </div>

        {/* Footer */}
        <div className="shrink-0 px-5 sm:px-6 py-3 border-t border-border bg-card flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => { handleClose(); navigate("/settings"); }}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
          >
            <GearSix className="h-3.5 w-3.5" /> Manage roles in Settings
          </button>
          <Button variant="ghost" onClick={handleClose} className="rounded-xl h-9 px-4 text-xs font-medium text-muted-foreground">
            Done
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function IconButton({ children, onClick, label, disabled, danger }: {
  children: React.ReactNode; onClick: () => void; label: string; disabled?: boolean; danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      className={`h-8 w-8 rounded-lg flex items-center justify-center transition-colors disabled:opacity-50 ${
        danger
          ? "text-muted-foreground hover:text-red-500 hover:bg-red-500/10"
          : "text-muted-foreground hover:bg-secondary hover:text-foreground"
      }`}
    >
      {children}
    </button>
  );
}
