-- Adds the room "mode" column for local (hotseat) vs online play.
-- Safe to run against an existing database without wiping data.
alter table rooms add column if not exists mode text not null default 'online';
