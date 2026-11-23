"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { ROLES } from "@/data/game-rules";
import type { RoleId, RoomMode } from "@/types/game";
import { FantasyVista } from "@/components/ui/FantasyVista";
import { HeroShowcase, RoleSelect } from "@/components/ui/RoleCard";
import { IconGlyph, type GlyphName } from "@/components/ui/IconGlyph";
import { Portrait } from "@/components/ui/Portrait";
import { ROLE_THEME } from "@/components/ui/roles";
import { Astrolabe } from "@/components/ui/Astrolabe";

interface RosterEntry {
  username: string;
  role: RoleId;
}

type Tab = "create" | "join" | "local";

export default function Home() {
  const router = useRouter();
  const [mode, setMode] = useState<"menu" | "create" | "join">("menu");
  const [roomMode, setRoomMode] = useState<RoomMode>("online");
  const [username, setUsername] = useState("");
  const [roomCode, setRoomCode] = useState("");
  const [selectedRole, setSelectedRole] = useState<RoleId | null>(null);
  // Local (hotseat) roster builder
  const [roster, setRoster] = useState<RosterEntry[]>([]);
  const [draftName, setDraftName] = useState("");
  const [draftRole, setDraftRole] = useState<RoleId | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [worldBuilding, setWorldBuilding] = useState(false);
  const [worldStep, setWorldStep] = useState(0);

  const takenRoles = new Set(roster.map((r) => r.role));
  const takenBy: Partial<Record<RoleId, string>> = {};
  roster.forEach((r) => (takenBy[r.role] = r.username));

  const worldSteps = [
    "Mapping the Schattenreich...",
    "Placing ancient evils...",
    "Hiding legendary artifacts...",
    "Spreading toxic corruption...",
    "Blessing sacred grounds...",
    "The world awaits...",
  ];

  // Auto-rejoin if token exists
  useEffect(() => {
    const token = localStorage.getItem("rejoin_token");
    if (token) {
      fetch("/api/rooms/rejoin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rejoinToken: token }),
      })
        .then((r) => r.json())
        .then((data) => {
          if (data.room) {
            router.push(`/${data.room.room_code}`);
          }
        })
        .catch(() => {});
    }
  }, [router]);

  const runWorldBuildingThenEnter = async (roomCode: string) => {
    setWorldBuilding(true);
    setLoading(false);
    for (let i = 0; i < worldSteps.length; i++) {
      setWorldStep(i);
      await new Promise((r) => setTimeout(r, 500));
    }
    await new Promise((r) => setTimeout(r, 500));
    router.push(`/${roomCode}`);
  };

  const addRosterPlayer = () => {
    if (draftName.trim().length < 2) {
      setError("Player name must be at least 2 characters");
      return;
    }
    if (!draftRole) {
      setError("Pick a role for this player");
      return;
    }
    setRoster((prev) => [...prev, { username: draftName.trim(), role: draftRole }]);
    setDraftName("");
    setDraftRole(null);
    setError("");
  };

  const handleCreate = async () => {
    setError("");

    // --- Local (hotseat) ---
    if (roomMode === "local") {
      if (roster.length < 2) {
        setError("Add at least two players to start a local game");
        return;
      }
      setLoading(true);
      try {
        const res = await fetch("/api/rooms/create", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mode: "local", players: roster }),
        });
        const data = await res.json();
        if (data.error) {
          setError(data.error);
          setLoading(false);
          return;
        }
        // One token for the whole device.
        localStorage.setItem("rejoin_token", data.hostToken);
        await runWorldBuildingThenEnter(data.room.room_code);
      } catch {
        setError("Failed to create room");
        setLoading(false);
        setWorldBuilding(false);
      }
      return;
    }

    // --- Online ---
    if (username.trim().length < 2) {
      setError("Username must be at least 2 characters");
      return;
    }
    if (!selectedRole) {
      setError("Choose a role to continue");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/rooms/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "online", username: username.trim(), role: selectedRole }),
      });
      const data = await res.json();
      if (data.error) {
        setError(data.error);
        setLoading(false);
        return;
      }
      localStorage.setItem("rejoin_token", data.player.rejoin_token);
      await runWorldBuildingThenEnter(data.room.room_code);
    } catch {
      setError("Failed to create room");
      setLoading(false);
      setWorldBuilding(false);
    }
  };

  const handleJoin = async () => {
    if (username.trim().length < 2) {
      setError("Username must be at least 2 characters");
      return;
    }
    if (roomCode.trim().length < 4) {
      setError("Enter a valid room code");
      return;
    }
    if (!selectedRole) {
      setError("Choose a role to continue");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/rooms/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomCode: roomCode.trim().toUpperCase(),
          username: username.trim(),
          role: selectedRole,
        }),
      });
      const data = await res.json();
      if (data.error) {
        setError(data.error);
        return;
      }
      localStorage.setItem("rejoin_token", data.player.rejoin_token);
      router.push(`/${data.room.room_code}`);
    } catch {
      setError("Failed to join room");
    } finally {
      setLoading(false);
    }
  };

  // ── Tab navigation (presentation over the existing mode / roomMode state) ──
  const activeTab: Tab = mode === "join" ? "join" : roomMode === "local" ? "local" : "create";
  const goTab = (t: Tab) => {
    if (t === "join") {
      setMode("join");
    } else {
      setMode("create");
      setRoomMode(t === "local" ? "local" : "online");
    }
    setError("");
  };
  const goMenu = () => {
    setMode("menu");
    setError("");
  };

  // World building loading screen
  if (worldBuilding) {
    const progress = ((worldStep + 1) / worldSteps.length) * 100;
    return (
      <div className="relative flex min-h-screen flex-1 flex-col items-center justify-center overflow-hidden bg-ink p-6 text-parchment">
        <FantasyVista dim={0.55} />
        <div className="relative z-10 flex w-full max-w-md flex-col items-center text-center animate-fade-up">
          <Astrolabe size={150} />

          <h2 className="mt-8 font-display text-3xl font-bold text-gilded sm:text-4xl">Setting Up The World</h2>
          <p className="mt-2 italic text-parchment-dim">The Schattenreich is being shaped...</p>

          <div className="panel-ornate mt-8 w-full px-6 py-5 text-left">
            <ul className="space-y-2.5">
              {worldSteps.map((step, i) => {
                const done = i < worldStep;
                const current = i === worldStep;
                return (
                  <li
                    key={i}
                    className={`flex items-center gap-3 transition-all duration-500 ${
                      done ? "text-gold" : current ? "text-parchment" : "text-parchment-dim/30"
                    }`}
                  >
                    <span
                      className={`flex h-5 w-5 items-center justify-center rounded-full border ${
                        done ? "border-gold bg-gold/20" : current ? "border-gold-bright animate-glow-pulse" : "border-parchment-dim/20"
                      }`}
                    >
                      {done ? (
                        <IconGlyph name="check" className="h-3 w-3" strokeWidth={3} />
                      ) : current ? (
                        <span className="h-1.5 w-1.5 rounded-full bg-gold-bright shadow-[0_0_8px_#f0a14a80]" />
                      ) : null}
                    </span>
                    <span className={current ? "font-semibold" : ""}>{step}</span>
                  </li>
                );
              })}
            </ul>
            <div className="mt-5 h-1.5 overflow-hidden rounded-full bg-black/60 shadow-[inset_0_0_0_1px_rgba(212,162,76,0.3)]">
              <div
                className="relative h-full rounded-full transition-[width] duration-500 ease-out"
                style={{ width: `${progress}%`, background: "linear-gradient(90deg, #8a5a1c, #d4a24c, #f3d27a)" }}
              >
                <div className="bar-shimmer" />
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const tabs: { id: Tab; label: string; icon: GlyphName; hint: string }[] = [
    { id: "create", label: "Create Realm", icon: "crown", hint: "Each player joins from their own device with the room code." },
    { id: "join", label: "Join Realm", icon: "door", hint: "Enter the code your host shared to join their party." },
    { id: "local", label: "Local Hotseat", icon: "users", hint: "Everyone plays on this one device, taking turns (hotseat)." },
  ];

  return (
    <div className="relative flex min-h-screen flex-1 flex-col overflow-x-hidden bg-ink text-parchment">
      <div className="fixed inset-0">
        <FantasyVista />
      </div>

      <main className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 flex-col items-center px-4 pb-16 pt-12 sm:pt-16">
        {/* ── Logo ── */}
        <header className="mb-10 text-center animate-rise-fade">
          <div className="mb-3 flex items-center justify-center gap-3 text-gold/70">
            <span className="h-px w-10 bg-gradient-to-r from-transparent to-gold/70 sm:w-20" />
            <IconGlyph name="sparkle" className="h-3.5 w-3.5" />
            <span className="font-display text-[0.65rem] uppercase tracking-[0.5em] text-gold/80">The Shadow Realm</span>
            <IconGlyph name="sparkle" className="h-3.5 w-3.5" />
            <span className="h-px w-10 bg-gradient-to-l from-transparent to-gold/70 sm:w-20" />
          </div>
          <h1
            data-text="SCHATTENREICH"
            className="shimmer-sweep text-gilded font-display font-black leading-none tracking-[0.08em]"
            style={{ fontSize: "clamp(2.1rem, 9vw, 6.2rem)" }}
          >
            SCHATTENREICH
          </h1>
          <p className="mt-4 font-display text-sm uppercase tracking-[0.35em] text-parchment-dim sm:text-base">
            A Multiplayer Fantasy Adventure
          </p>
          <p className="mt-2 text-lg italic text-parchment/70">Gather your party. Brave the dark. Slay the beast. Claim the treasure.</p>
        </header>

        {/* ── Title menu ── */}
        {mode === "menu" && (
          <>
            <div className="grid w-full max-w-3xl grid-cols-1 gap-4 sm:grid-cols-3 animate-fade-up" style={{ animationDelay: "150ms" }}>
              {tabs.map((t, i) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => goTab(t.id)}
                  className={`group panel-ornate flex flex-col items-center gap-2 px-5 py-6 text-center transition-all duration-300 hover:-translate-y-1 hover:border-gold-bright/70 ${
                    i === 0 ? "ring-1 ring-gold/40" : ""
                  }`}
                >
                  <span className="flex h-14 w-14 items-center justify-center rounded-full border border-gold/50 bg-[radial-gradient(circle,rgba(212,162,76,0.14),transparent_70%)] text-gold-bright transition-transform duration-300 group-hover:scale-110 group-hover:shadow-[0_0_24px_-2px_rgba(240,161,74,0.4)]">
                    <IconGlyph name={t.icon} className="h-7 w-7" />
                  </span>
                  <span className="font-display text-lg font-bold tracking-[0.08em] text-gold-bright">{t.label}</span>
                  <span className="text-sm leading-snug text-parchment-dim">{t.hint}</span>
                </button>
              ))}
            </div>

            <section className="mt-14 w-full">
              <h2 className="heading-flourish mb-5 text-[0.75rem]">Choose from six heroes</h2>
              <HeroShowcase />
            </section>
          </>
        )}

        {/* ── Create / Join / Local panel ── */}
        {mode !== "menu" && (
          <div className="panel-ornate w-full max-w-3xl animate-fade-up">
            {/* tabs */}
            <div className="flex border-b border-gold/20">
              {tabs.map((t) => {
                const on = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => goTab(t.id)}
                    className={`relative flex flex-1 items-center justify-center gap-2 px-2 py-3.5 font-display text-[0.7rem] uppercase tracking-[0.14em] transition-colors sm:text-xs ${
                      on ? "text-gold-bright" : "text-parchment-dim/70 hover:text-parchment"
                    }`}
                  >
                    <IconGlyph name={t.icon} className="hidden h-4 w-4 sm:block" />
                    {t.label}
                    {on && (
                      <span className="absolute inset-x-4 -bottom-px h-[2px] bg-gradient-to-r from-transparent via-gold-bright to-transparent shadow-[0_0_10px_#f0a14a80]" />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="p-5 sm:p-7">
              <p className="mb-5 text-center italic text-parchment-dim">{tabs.find((t) => t.id === activeTab)?.hint}</p>

              {/* ── Online create ── */}
              {mode === "create" && roomMode === "online" && (
                <div className="space-y-5">
                  <Field label="Your name" icon="quill">
                    <input
                      type="text"
                      placeholder="Your username"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      className="input-rune"
                      maxLength={20}
                    />
                  </Field>
                  <div>
                    <h3 className="heading-flourish mb-3">Choose your hero</h3>
                    <RoleSelect value={selectedRole} onPick={setSelectedRole} />
                  </div>
                </div>
              )}

              {/* ── Local hotseat roster ── */}
              {mode === "create" && roomMode === "local" && (
                <div className="space-y-5">
                  <div>
                    <h3 className="heading-flourish mb-3">Your party ({roster.length})</h3>
                    {roster.length === 0 ? (
                      <p className="rounded-lg border border-dashed border-gold/25 py-4 text-center text-sm italic text-parchment-dim/70">
                        No heroes yet. Add at least two below.
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {roster.map((r, i) => (
                          <div
                            key={i}
                            className="flex items-center gap-3 rounded-lg border bg-black/30 px-3 py-2 animate-fade-up"
                            style={{ borderColor: `${ROLE_THEME[r.role].glow}55` }}
                          >
                            <Portrait role={r.role} size={40} />
                            <div className="min-w-0 flex-1">
                              <p className="truncate font-display text-sm font-semibold text-parchment">{r.username}</p>
                              <p className="text-xs" style={{ color: ROLE_THEME[r.role].glow }}>
                                {ROLES[r.role].name}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => setRoster((prev) => prev.filter((_, j) => j !== i))}
                              className="flex h-7 w-7 items-center justify-center rounded-full text-parchment-dim transition-colors hover:bg-blood/20 hover:text-[#ff8a8a]"
                              title="Remove"
                            >
                              <IconGlyph name="close" className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <Field label="Next hero's name" icon="quill">
                    <input
                      type="text"
                      placeholder="Player name"
                      value={draftName}
                      onChange={(e) => setDraftName(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && addRosterPlayer()}
                      className="input-rune"
                      maxLength={20}
                    />
                  </Field>
                  <div>
                    <h3 className="heading-flourish mb-3">Role for this player</h3>
                    <RoleSelect value={draftRole} onPick={setDraftRole} disabledRoles={takenRoles} takenBy={takenBy} />
                  </div>
                  <button type="button" onClick={addRosterPlayer} className="btn-ghost w-full py-2.5 font-display text-sm uppercase tracking-[0.12em]">
                    <IconGlyph name="plus" className="h-4 w-4" /> Add player
                  </button>
                </div>
              )}

              {/* ── Join ── */}
              {mode === "join" && (
                <div className="space-y-5">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Your name" icon="quill">
                      <input
                        type="text"
                        placeholder="Your username"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        className="input-rune"
                        maxLength={20}
                      />
                    </Field>
                    <Field label="Realm code" icon="key">
                      <input
                        type="text"
                        placeholder="A1B2C3"
                        value={roomCode}
                        onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                        className="input-rune text-center font-display text-xl tracking-[0.5em] text-gold-bright"
                        maxLength={6}
                      />
                    </Field>
                  </div>
                  <div>
                    <h3 className="heading-flourish mb-3">Choose your hero</h3>
                    <RoleSelect value={selectedRole} onPick={setSelectedRole} />
                  </div>
                </div>
              )}

              {error && (
                <p className="mt-5 flex items-center justify-center gap-2 rounded-lg border border-blood/50 bg-blood/10 px-3 py-2 text-center text-sm text-[#ff9a9a] animate-shake">
                  <IconGlyph name="skull" className="h-4 w-4" />
                  {error}
                </p>
              )}

              <div className="mt-6 flex flex-col-reverse items-center gap-3 sm:flex-row">
                <button
                  type="button"
                  onClick={goMenu}
                  className="flex items-center gap-1 px-3 py-2 font-display text-xs uppercase tracking-[0.14em] text-parchment-dim transition-colors hover:text-gold-bright"
                >
                  <IconGlyph name="chevronLeft" className="h-4 w-4" /> Back
                </button>
                <button
                  type="button"
                  onClick={mode === "join" ? handleJoin : handleCreate}
                  disabled={loading}
                  className="btn-rune w-full flex-1 px-6 py-3.5 text-base font-bold sm:w-auto"
                >
                  {loading ? (
                    <>
                      <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#1a1206]/30 border-t-[#1a1206]" />
                      Loading...
                    </>
                  ) : mode === "join" ? (
                    <>
                      <IconGlyph name="door" className="h-5 w-5" /> Join
                    </>
                  ) : roomMode === "local" ? (
                    <>
                      <IconGlyph name="users" className="h-5 w-5" /> Create Local Game
                    </>
                  ) : (
                    <>
                      <IconGlyph name="crown" className="h-5 w-5" /> Create
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

function Field({ label, icon, children }: { label: string; icon: GlyphName; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 flex items-center gap-1.5 font-display text-[0.68rem] uppercase tracking-[0.16em] text-gold/90">
        <IconGlyph name={icon} className="h-3.5 w-3.5" />
        {label}
      </span>
      {children}
    </label>
  );
}
