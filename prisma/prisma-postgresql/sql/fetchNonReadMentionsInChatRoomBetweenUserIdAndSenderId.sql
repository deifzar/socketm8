-- @param {String} $1:userid The user id
-- @param {String} $2:senderid The sender user id
-- @param {String} $3:room The chat room
SELECT id, userid, message, metadata, read, created_at, userrole, type
FROM public.cptm8notifications
WHERE read IS false AND userrole IS NULL AND userid::text = $1 AND metadata ->> 'senderid'::text = $2 AND metadata ->> 'room'::text = $3;