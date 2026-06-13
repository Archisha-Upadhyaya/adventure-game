"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { ROLES } from "@/data/game-rules";
import type { RoleId, RoomMode } from "@/types/game";

interface RosterEntry {
  username: string;
  role: RoleId;
}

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

  // World building loading screen
  if (worldBuilding) {
    return (
      <div className="flex flex-col flex-1 items-center justify-center bg-zinc-950 text-zinc-100 font-sans p-8">
        <div className="text-center">
          {/* Animated compass spinner */}
          <div className="relative w-24 h-24 mx-auto mb-8">
            <div className="absolute inset-0 border-2 border-amber-600/30 rounded-full" />
            <div className="absolute inset-0 border-2 border-transparent border-t-amber-500 rounded-full animate-spin" />
            <div className="absolute inset-3 border-2 border-transparent border-b-amber-400/50 rounded-full animate-spin" style={{ animationDirection: "reverse", animationDuration: "1.5s" }} />
            <div className="absolute inset-0 flex items-center justify-center">
              <span className="text-amber-500 text-2xl">?</span>
            </div>
          </div>

          <h2 className="text-2xl font-bold mb-2 text-amber-400">Setting Up The World</h2>
          <p className="text-zinc-500 text-sm mb-8">The Schattenreich is being shaped...</p>

          {/* Step progress */}
          <div className="w-80 space-y-2">
            {worldSteps.map((step, i) => (
              <div
                key={i}
                className={`flex items-center gap-3 text-sm transition-all duration-300 ${
                  i < worldStep
                    ? "text-amber-400"
                    : i === worldStep
                    ? "text-zinc-200"
                    : "text-zinc-700"
                }`}
              >
                <span className="w-4 text-center">
                  {i < worldStep ? "~" : i === worldStep ? "*" : " "}
                </span>
                <span>{step}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const RoleGrid = ({
    value,
    onPick,
    disabledRoles,
  }: {
    value: RoleId | null;
    onPick: (r: RoleId) => void;
    disabledRoles?: Set<RoleId>;
  }) => (
    <div className="grid grid-cols-3 gap-2">
      {(Object.keys(ROLES) as RoleId[]).map((roleId) => {
        const role = ROLES[roleId];
        const isSelected = value === roleId;
        const isDisabled = disabledRoles?.has(roleId) ?? false;
        return (
          <button
            key={roleId}
            disabled={isDisabled}
            onClick={() => onPick(roleId)}
            className={`flex flex-col items-center p-2 rounded-lg border text-center transition-all ${
              isDisabled
                ? "border-zinc-800 bg-zinc-900/50 opacity-40 cursor-not-allowed"
                : isSelected
                ? "border-amber-500 bg-amber-500/15 ring-1 ring-amber-500/40"
                : "border-zinc-700 bg-zinc-900 hover:border-zinc-500 hover:bg-zinc-800"
            }`}
          >
            <img
              src={`/sprites/characters/${roleId.toLowerCase()}.png`}
              alt={role.name}
              className="h-16 w-auto object-contain mb-1"
              draggable={false}
            />
            <div className="font-bold text-xs leading-tight">{role.name}</div>
            <div className="text-[10px] text-zinc-400 leading-tight mt-0.5 line-clamp-2">{role.description}</div>
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="flex flex-col flex-1 items-center justify-center bg-zinc-950 text-zinc-100 font-sans p-8">
      <div className="text-center mb-12">
        <h1 className="text-5xl font-bold mb-3 tracking-tight">SCHATTENREICH</h1>
        <p className="text-zinc-400 text-lg">A Multiplayer Fantasy Adventure</p>
      </div>

      {mode === "menu" && (
        <div className="flex flex-col gap-4 w-80">
          <button
            onClick={() => setMode("create")}
            className="w-full py-3 px-6 bg-amber-600 hover:bg-amber-500 text-white font-semibold rounded-lg transition-colors"
          >
            Create Room
          </button>
          <button
            onClick={() => setMode("join")}
            className="w-full py-3 px-6 bg-zinc-800 hover:bg-zinc-700 text-zinc-100 font-semibold rounded-lg border border-zinc-700 transition-colors"
          >
            Join Room
          </button>
        </div>
      )}

      {mode === "create" && (
        <div className="flex flex-col gap-4 w-96">
          {/* Online / Local toggle */}
          <div className="grid grid-cols-2 gap-2 rounded-lg border border-zinc-700 bg-zinc-900 p-1">
            {(["online", "local"] as RoomMode[]).map((m) => (
              <button
                key={m}
                onClick={() => {
                  setRoomMode(m);
                  setError("");
                }}
                className={`rounded-md py-2 text-sm font-semibold capitalize transition-colors ${
                  roomMode === m ? "bg-amber-600 text-white" : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {m === "online" ? "🌐 Online" : "🛋️ Local"}
              </button>
            ))}
          </div>
          <p className="text-center text-xs text-zinc-500 -mt-2">
            {roomMode === "online"
              ? "Each player joins from their own device with the room code."
              : "Everyone plays on this one device, taking turns (hotseat)."}
          </p>

          {roomMode === "online" ? (
            <>
              <input
                type="text"
                placeholder="Your username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full py-3 px-4 bg-zinc-900 border border-zinc-700 rounded-lg text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                maxLength={20}
              />
              <div>
                <p className="text-zinc-400 text-sm mb-2">Choose your role:</p>
                <RoleGrid value={selectedRole} onPick={setSelectedRole} />
              </div>
            </>
          ) : (
            <div className="flex flex-col gap-3">
              {/* Current roster */}
              {roster.length > 0 && (
                <div className="rounded-lg border border-zinc-700 bg-zinc-900/60 p-2">
                  <p className="mb-1 px-1 text-[10px] uppercase tracking-wider text-zinc-500">
                    Players ({roster.length})
                  </p>
                  <div className="space-y-1">
                    {roster.map((r, i) => (
                      <div
                        key={i}
                        className="flex items-center justify-between rounded-md bg-zinc-800/70 px-3 py-1.5 text-sm"
                      >
                        <span className="font-medium">{r.username}</span>
                        <span className="flex items-center gap-2">
                          <span className="text-xs text-amber-300">{ROLES[r.role].name}</span>
                          <button
                            onClick={() => setRoster((prev) => prev.filter((_, j) => j !== i))}
                            className="text-zinc-500 hover:text-red-400"
                            title="Remove"
                          >
                            ✕
                          </button>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Add-a-player form */}
              <input
                type="text"
                placeholder="Player name"
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && addRosterPlayer()}
                className="w-full py-3 px-4 bg-zinc-900 border border-zinc-700 rounded-lg text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                maxLength={20}
              />
              <div>
                <p className="text-zinc-400 text-sm mb-2">Role for this player:</p>
                <RoleGrid value={draftRole} onPick={setDraftRole} disabledRoles={takenRoles} />
              </div>
              <button
                onClick={addRosterPlayer}
                className="w-full rounded-lg border border-zinc-600 bg-zinc-800 py-2 text-sm font-semibold text-zinc-200 transition-colors hover:bg-zinc-700"
              >
                + Add player
              </button>
            </div>
          )}

          {error && <p className="text-red-400 text-sm text-center">{error}</p>}

          <button
            onClick={handleCreate}
            disabled={loading}
            className="w-full py-3 px-6 bg-amber-600 hover:bg-amber-500 disabled:bg-zinc-700 disabled:text-zinc-500 text-white font-semibold rounded-lg transition-colors"
          >
            {loading ? "Loading..." : roomMode === "local" ? `Create Local Game` : "Create"}
          </button>

          <button
            onClick={() => {
              setMode("menu");
              setError("");
            }}
            className="text-zinc-500 hover:text-zinc-300 text-sm transition-colors"
          >
            Back
          </button>
        </div>
      )}

      {mode === "join" && (
        <div className="flex flex-col gap-4 w-80">
          <input
            type="text"
            placeholder="Your username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            className="w-full py-3 px-4 bg-zinc-900 border border-zinc-700 rounded-lg text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-amber-500"
            maxLength={20}
          />
          <input
            type="text"
            placeholder="Room code (e.g. A1B2C3)"
            value={roomCode}
            onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
            className="w-full py-3 px-4 bg-zinc-900 border border-zinc-700 rounded-lg text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-amber-500 tracking-widest text-center text-lg"
            maxLength={6}
          />
          <div>
            <p className="text-zinc-400 text-sm mb-2">Choose your role:</p>
            <RoleGrid value={selectedRole} onPick={setSelectedRole} />
          </div>

          {error && <p className="text-red-400 text-sm text-center">{error}</p>}

          <button
            onClick={handleJoin}
            disabled={loading}
            className="w-full py-3 px-6 bg-amber-600 hover:bg-amber-500 disabled:bg-zinc-700 disabled:text-zinc-500 text-white font-semibold rounded-lg transition-colors"
          >
            {loading ? "Loading..." : "Join"}
          </button>

          <button
            onClick={() => {
              setMode("menu");
              setError("");
            }}
            className="text-zinc-500 hover:text-zinc-300 text-sm transition-colors"
          >
            Back
          </button>
        </div>
      )}
    </div>
  );
}
