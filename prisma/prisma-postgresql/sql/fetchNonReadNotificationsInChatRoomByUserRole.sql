-- @param {String} $1:room The chat room
-- @param {String} $2:userrole The user role type
SELECT id, userid, message, metadata, read, created_at, userrole, type
FROM public.cptm8notifications
WHERE read IS false AND userid IS NULL AND userrole::text = $2 AND metadata ->> 'room'::text = $1;