import { rejoinRoom } from "@/lib/game-engine/room-service";

export async function POST(request: Request) {
  try {
    const { rejoinToken } = await request.json();

    if (!rejoinToken) {
      return Response.json(
        { error: "Rejoin token required" },
        { status: 400 }
      );
    }

    const result = await rejoinRoom(rejoinToken);
    if (!result) {
      return Response.json(
        { error: "Invalid rejoin token" },
        { status: 404 }
      );
    }

    return Response.json({
      room: {
        id: result.room.id,
        room_code: result.room.room_code,
        status: result.room.status,
      },
      player: {
        id: result.player.id,
        username: result.player.username,
        role: result.player.role,
      },
    });
  } catch (err: any) {
    return Response.json(
      { error: err.message || "Failed to rejoin" },
      { status: 500 }
    );
  }
}
