-- Historical discordName values are account usernames, never guild nicknames.
-- Leave those rows intact. Only new check-ins and new account links capture a nickname.
ALTER TABLE "AttendanceRecord" ADD COLUMN "serverNickname" TEXT;
