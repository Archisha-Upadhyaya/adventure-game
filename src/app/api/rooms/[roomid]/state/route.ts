import { supabaseAdmin } from "@/lib/supabase";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ roomid: string }> }
) {
  try {
    const { roomid } = await params;

    const [roomRes, playersRes, eventsRes] = await Promise.all([
      supabaseAdmin.from("rooms").select("*").eq("id", roomid).single(),
      supabaseAdmin.from("players").select("*").eq("room_id", roomid),
      supabaseAdmin
        .from("room_events")
        .select("*")
        .eq("room_id", roomid)
        .order("created_at", { ascending: true })
        .limit(50),
    ]);

    if (roomRes.error || !roomRes.data) {
      return Response.json({ error: "Room not found" }, { status: 404 });
    }

    // Strip sensitive data from players
    const safePlayers = (playersRes.data || []).map((p) => ({
      ...p,
      rejoin_token: "",
      socket_id: null,
    }));

    return Response.json({
      room: roomRes.data,
      players: safePlayers,
      events: eventsRes.data || [],
    });
  } catch (err: any) {
    return Response.json(
      { error: err.message || "Failed to get room state" },
      { status: 500 }
    );
  }
}
