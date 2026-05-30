import { joinRoom } from "@/lib/game-engine/room-service";

export async function POST(request: Request) {
  try {
    const { roomCode, username, role } = await request.json();

    if (!roomCode || !username) {
      return Response.json(
        { error: "Room code and username required" },
        { status: 400 }
      );
    }

    if (!role) {
      return Response.json(
        { error: "Role is required" },
        { status: 400 }
      );
    }

    if (username.trim().length < 2) {
      return Response.json(
        { error: "Username must be at least 2 characters" },
        { status: 400 }
      );
    }

    const { room, player } = await joinRoom(roomCode, username.trim(), role);

    return Response.json({
      room: { id: room.id, room_code: room.room_code, status: room.status },
      player: { id: player.id, rejoin_token: player.rejoin_token },
    });
  } catch (err: any) {
    return Response.json(
      { error: err.message || "Failed to join room" },
      { status: 500 }
    );
  }
}
