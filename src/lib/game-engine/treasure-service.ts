import type { Player, WorldEntity } from '@/types/game';
import { supabaseAdmin } from '@/lib/supabase';
import { getPlayer, getWorldEntity, addRoomEvent, updateRoomStatus } from './room-service';
import { getPlayerPosition } from './game-state-store';
import { isBossDefeated, isTreasureFound, setTreasureFound } from './game-state-store';
import regionsData from '@/data/regions.json';

function getTreasureRegion(worldEntity: WorldEntity): string | null {
  for (const region of regionsData.regions) {
    const cx = region.boundings.reduce((sum, p) => sum + p.x, 0) / region.boundings.length;
    const cy = region.boundings.reduce((sum, p) => sum + p.y, 0) / region.boundings.length;
    const dist = Math.sqrt((cx - worldEntity.treasure_x) ** 2 + (cy - worldEntity.treasure_y) ** 2);
    if (dist < 100) return region.id;
  }
  return null;
}

export async function checkTreasure(
  playerId: string,
  regionId: string,
  worldEntity: WorldEntity
): Promise<boolean> {
  if (!isBossDefeated(worldEntity.room_id)) return false;
  if (isTreasureFound(worldEntity.room_id)) return false;

  const treasureRegion = getTreasureRegion(worldEntity);
  if (!treasureRegion || regionId !== treasureRegion) return false;

  const player = await getPlayer(playerId);
  if (!player) return false;

  setTreasureFound(worldEntity.room_id);

  await updateRoomStatus(player.room_id, 'finished');

  await addRoomEvent(
    player.room_id,
    playerId,
    'TREASURE_FOUND',
    `${player.username} found the legendary treasure!`,
    'VICTORY! The players have won!'
  );

  return true;
}

export async function checkWinCondition(roomId: string): Promise<'players' | 'boss' | null> {
  if (isBossDefeated(roomId) && isTreasureFound(roomId)) {
    return 'players';
  }

  const { data: players } = await supabaseAdmin
    .from('players')
    .select('hp')
    .eq('room_id', roomId);

  if (players && players.length > 0 && players.every((p) => p.hp <= 0)) {
    return 'boss';
  }

  return null;
}
