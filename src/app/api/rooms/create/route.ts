import { createRoom, createLocalRoom } from "@/lib/game-engine/room-service";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const mode = body.mode === "local" ? "local" : "online";

    // --- Local (hotseat) mode: a roster of players is created on one device ---
    if (mode === "local") {
      const roster = Array.isArray(body.players) ? body.players : [];
      const cleaned = roster
        .map((p: any) => ({ username: String(p?.username ?? "").trim(), role: p?.role }))
        .filter((p: { username: string; role: unknown }) => p.username.length >= 2 && p.role);

      if (cleaned.length < 2) {
        return Response.json(
          { error: "Add at least two players, each with a name and a role" },
          { status: 400 }
        );
      }

      const { room, players, hostToken } = await createLocalRoom(cleaned);
      return Response.json({
        room: { id: room.id, room_code: room.room_code, status: room.status, mode: room.mode },
        // The device stores this single token; players[] lets it render the roster.
        hostToken,
        players: players.map((p) => ({ id: p.id, username: p.username, role: p.role, is_host: p.is_host })),
      });
    }

    // --- Online mode: a single host player ---
    const { username, role } = body;

    if (!username || username.trim().length < 2) {
      return Response.json(
        { error: "Username must be at least 2 characters" },
        { status: 400 }
      );
    }

    if (!role) {
      return Response.json({ error: "Role is required" }, { status: 400 });
    }

    const { room, player } = await createRoom(username.trim(), role, "online");

    return Response.json({
      room: { id: room.id, room_code: room.room_code, status: room.status, mode: room.mode },
      player: { id: player.id, rejoin_token: player.rejoin_token },
    });
  } catch (err: any) {
    return Response.json(
      { error: err.message || "Failed to create room" },
      { status: 500 }
    );
  }
}
