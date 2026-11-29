// Atomic reservation scripts (spec B2). Each runs as one Lua script inside Redis, so no other
// command can interleave: stock can never go negative and nothing is sold twice.
//
// Keys (spec section 3):
//   stock:{eventId}:{ticketTypeId}   integer, tickets available now
//   res:{reservationId}              hash: userId, eventId, lines "tt:qty,tt:qty", expiresAt, status, extended
//   res_expiry:{eventId}             sorted set: reservationId → expiresAt (ms)
//   held:{eventId}:{userId}          integer, tickets the person holds or bought (per-person limit)
//
// Expiry never relies on Redis TTL (the key would vanish before we know what stock to return):
// res_expiry + sweep do it. The 1-day TTL on res:* is only garbage collection.

const RELEASE_ONE = `
local function release_one(resKey, expiryKey, resId)
  if redis.call('EXISTS', resKey) == 0 then
    redis.call('ZREM', expiryKey, resId)
    return 0
  end
  local h = redis.call('HMGET', resKey, 'status', 'eventId', 'userId', 'lines')
  if h[1] == 'paid' then return 0 end
  local total = 0
  for tt, q in string.gmatch(h[4], '([^:,]+):(%d+)') do
    redis.call('INCRBY', 'stock:' .. h[2] .. ':' .. tt, q)
    total = total + tonumber(q)
  end
  local heldKey = 'held:' .. h[2] .. ':' .. h[3]
  if redis.call('DECRBY', heldKey, total) <= 0 then redis.call('DEL', heldKey) end
  redis.call('DEL', resKey)
  redis.call('ZREM', expiryKey, resId)
  return total
end
`;

/**
 * KEYS: held, res, res_expiry, stock_1..stock_n
 * ARGV: resId, userId, eventId, expiresAt, maxPerPerson, ttlSeconds, lines, qty_1..qty_n
 * Returns {1,'ok'} | {0,'exists'} | {0,'limit',held} | {0,'sold_out',i} | {0,'not_initialized',i}
 */
export const RESERVE_LUA = `
if redis.call('EXISTS', KEYS[2]) == 1 then return {0, 'exists'} end
local n = #KEYS - 3
local total = 0
for i = 1, n do total = total + tonumber(ARGV[7 + i]) end
local held = tonumber(redis.call('GET', KEYS[1]) or '0')
if held + total > tonumber(ARGV[5]) then return {0, 'limit', tostring(held)} end
for i = 1, n do
  local s = redis.call('GET', KEYS[3 + i])
  if not s then return {0, 'not_initialized', tostring(i)} end
  if tonumber(s) < tonumber(ARGV[7 + i]) then return {0, 'sold_out', tostring(i)} end
end
for i = 1, n do redis.call('DECRBY', KEYS[3 + i], ARGV[7 + i]) end
redis.call('INCRBY', KEYS[1], total)
redis.call('EXPIRE', KEYS[1], 172800)
redis.call('HSET', KEYS[2], 'userId', ARGV[2], 'eventId', ARGV[3], 'lines', ARGV[7],
           'expiresAt', ARGV[4], 'status', 'held', 'extended', '0')
redis.call('EXPIRE', KEYS[2], ARGV[6])
redis.call('ZADD', KEYS[3], ARGV[4], ARGV[1])
return {1, 'ok'}
`;

/** KEYS: res, res_expiry · ARGV: resId · Returns tickets put back (0 if missing or paid). */
export const RELEASE_LUA = `${RELEASE_ONE}
return release_one(KEYS[1], KEYS[2], ARGV[1])
`;

/** KEYS: res, res_expiry · ARGV: resId · Returns -1 missing/expired, 0 already paid, 1 confirmed. */
export const CONFIRM_LUA = `
if redis.call('EXISTS', KEYS[1]) == 0 then return -1 end
if redis.call('HGET', KEYS[1], 'status') == 'paid' then return 0 end
redis.call('HSET', KEYS[1], 'status', 'paid')
redis.call('ZREM', KEYS[2], ARGV[1])
return 1
`;

/** KEYS: res, res_expiry · ARGV: resId, byMs · Returns the new expiresAt, or -1 if not allowed. */
export const EXTEND_LUA = `
if redis.call('EXISTS', KEYS[1]) == 0 then return -1 end
local h = redis.call('HMGET', KEYS[1], 'status', 'extended', 'expiresAt')
if h[1] ~= 'held' or h[2] == '1' then return -1 end
local nextAt = tonumber(h[3]) + tonumber(ARGV[2])
redis.call('HSET', KEYS[1], 'expiresAt', tostring(nextAt), 'extended', '1')
redis.call('ZADD', KEYS[2], nextAt, ARGV[1])
return nextAt
`;

/** KEYS: stock_from, stock_to · Moves all remaining stock (organizer "open next wave now"). */
export const MOVE_STOCK_LUA = `
local left = tonumber(redis.call('GET', KEYS[1]) or '0')
if left <= 0 then return 0 end
redis.call('SET', KEYS[1], 0)
redis.call('INCRBY', KEYS[2], left)
return left
`;

/** KEYS: res_expiry · ARGV: now, limit · Releases up to `limit` expired holds; returns their ids. */
export const SWEEP_LUA = `${RELEASE_ONE}
local ids = redis.call('ZRANGEBYSCORE', KEYS[1], '-inf', ARGV[1], 'LIMIT', 0, tonumber(ARGV[2]))
for _, id in ipairs(ids) do release_one('res:' .. id, KEYS[1], id) end
return ids
`;
