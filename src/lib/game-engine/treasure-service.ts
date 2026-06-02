import type { Player, WorldEntity } from '@/types/game';
import { getPlayer, getWorldEntity, addRoomEvent, updateRoomStatus, getRoomPlayers } from './room-service';
import { getPlayerPosition } from './game-state-store';
import { isBossDefeated, isTreasureFound, setTreasureFound } from './game-state-store';
import regionsData from '@/data/regions.json';

function getTreasureRegion(worldEntity: WorldEntity): string | null {
  return worldEntity.treasure_region || null;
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

export async function checkWinCondition(roomId: string): Promise<'WIN' | 'LOSE' | null> {
  // Heroes win the moment the treasure is claimed (claiming it already requires
  // the boss to be defeated and the finder to be alive — see checkTreasure).
  if (isBossDefeated(roomId) && isTreasureFound(roomId)) {
    return 'WIN';
  }

  const players = await getRoomPlayers(roomId);
  if (players.length > 0 && players.every((p) => p.hp <= 0)) {
    return 'LOSE';
  }

  return null;
}
