"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { ROLES } from "@/data/game-rules";
import type { RoleId } from "@/types/game";

export default function Home() {
  const router = useRouter();
  const [mode, setMode] = useState<"menu" | "create" | "join">("menu");
  const [username, setUsername] = useState("");
  const [roomCode, setRoomCode] = useState("");
  const [selectedRole, setSelectedRole] = useState<RoleId | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [worldBuilding, setWorldBuilding] = useState(false);
  const [worldStep, setWorldStep] = useState(0);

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

  const handleCreate = async () => {
    if (username.trim().length < 2) {
      setError("Username must be at least 2 characters");
      return;
    }
    if (!selectedRole) {
      setError("Choose a role to continue");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/rooms/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: username.trim(), role: selectedRole }),
      });
      const data = await res.json();
      if (data.error) {
        setError(data.error);
        setLoading(false);
        return;
      }
      localStorage.setItem("rejoin_token", data.player.rejoin_token);

      // Show world building animation
      setWorldBuilding(true);
      setLoading(false);

      // Step through world building messages
      for (let i = 0; i < worldSteps.length; i++) {
        setWorldStep(i);
        await new Promise((r) => setTimeout(r, 500));
      }

      // Small final pause
      await new Promise((r) => setTimeout(r, 500));

      router.push(`/${data.room.room_code}`);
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

      {mode !== "menu" && (
        <div className="flex flex-col gap-4 w-80">
          <input
            type="text"
            placeholder="Your username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            className="w-full py-3 px-4 bg-zinc-900 border border-zinc-700 rounded-lg text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-amber-500"
            maxLength={20}
          />

          {mode === "join" && (
            <input
              type="text"
              placeholder="Room code (e.g. A1B2C3)"
              value={roomCode}
              onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
              className="w-full py-3 px-4 bg-zinc-900 border border-zinc-700 rounded-lg text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-amber-500 tracking-widest text-center text-lg"
              maxLength={6}
            />
          )}

          <div>
            <p className="text-zinc-400 text-sm mb-2">Choose your role:</p>
            <div className="grid grid-cols-2 gap-2">
              {(Object.keys(ROLES) as RoleId[]).map((roleId) => {
                const role = ROLES[roleId];
                const isSelected = selectedRole === roleId;
                return (
                  <button
                    key={roleId}
                    onClick={() => setSelectedRole(roleId)}
                    className={`p-3 rounded-lg border text-left text-sm transition-all ${
                      isSelected
                        ? "border-amber-500 bg-amber-500/20"
                        : "border-zinc-700 bg-zinc-900 hover:border-zinc-500"
                    }`}
                  >
                    <div className="font-bold">{role.name}</div>
                    <div className="text-xs text-zinc-400 truncate">{role.description}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {error && <p className="text-red-400 text-sm text-center">{error}</p>}

          <button
            onClick={mode === "create" ? handleCreate : handleJoin}
            disabled={loading}
            className="w-full py-3 px-6 bg-amber-600 hover:bg-amber-500 disabled:bg-zinc-700 disabled:text-zinc-500 text-white font-semibold rounded-lg transition-colors"
          >
            {loading
              ? "Loading..."
              : mode === "create"
              ? "Create"
              : "Join"}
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
