-- @param {String} $1:userrole The user role type
-- @param {String} $2:room The chat room
SELECT id, userid, message, metadata, read, created_at, userrole, type
FROM public.cptm8notifications
WHERE read IS false AND userid IS NULL AND userrole::text = $1 AND metadata ->> 'room'::text = $2;