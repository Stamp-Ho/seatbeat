-- Run on an isolated test project, in one connection, after all migrations.
BEGIN;
CREATE TEMP TABLE seatbeat_test_context(id integer);
CREATE FUNCTION pg_temp.assert_true(value boolean, label text) RETURNS void
LANGUAGE plpgsql AS $$ BEGIN
  IF value IS DISTINCT FROM true THEN RAISE EXCEPTION 'Assertion failed: %', label; END IF;
END $$;
CREATE FUNCTION pg_temp.expect_error(statement text, expected_state text) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    EXECUTE statement;
  EXCEPTION WHEN OTHERS THEN
    IF SQLSTATE = expected_state THEN RETURN; END IF;
    RAISE;
  END;
  RAISE EXCEPTION 'Expected SQLSTATE % for %', expected_state, statement;
END $$;

INSERT INTO auth.users(id) VALUES
  ('00000000-0000-0000-0000-000000000001'),
  ('00000000-0000-0000-0000-000000000002'),
  ('00000000-0000-0000-0000-000000000003'),
  ('00000000-0000-0000-0000-000000000004'),
  ('00000000-0000-0000-0000-000000000005'),
  ('00000000-0000-0000-0000-000000000006');
INSERT INTO global.classes(id, generation, class_number) OVERRIDING SYSTEM VALUE
  VALUES (910001, 99999, 1), (910002, 99999, 2);
INSERT INTO global.users(id, username, role, class_id, auth_user_id) OVERRIDING SYSTEM VALUE VALUES
  (920001, '__test_super1', 'super_admin', NULL, '00000000-0000-0000-0000-000000000001'),
  (920002, '__test_super2', 'super_admin', NULL, '00000000-0000-0000-0000-000000000002'),
  (920003, '__test_teacher', 'teacher', 910001, '00000000-0000-0000-0000-000000000003'),
  (920004, '__test_a1', 'user', 910001, '00000000-0000-0000-0000-000000000004'),
  (920005, '__test_b1', 'user', 910002, '00000000-0000-0000-0000-000000000005'),
  (920006, '__test_a2', 'user', 910001, NULL),
  (920007, '__test_a3', 'user', 910001, NULL),
  (920008, '__test_a4', 'user', 910001, NULL),
  (920009, '__test_b2', 'user', 910002, NULL);
INSERT INTO global.seat_rounds(id, class_id, round, title, people_per_group, is_gamble_enabled) OVERRIDING SYSTEM VALUE
  VALUES (930001, 910001, 1, 'test A', 2, true), (930002, 910002, 1, 'test B', 2, true);
INSERT INTO global.seat_groups(id, round_id, group_name, member_1_id, member_2_id) OVERRIDING SYSTEM VALUE VALUES
  (940001, 930001, 'A1', 920004, 920006), (940002, 930001, 'A2', 920007, 920008),
  (940003, 930002, 'B1', 920005, 920009);
INSERT INTO global.seat_allocations(id, round_id, seat_code, group_id, bid_price, updated_at) OVERRIDING SYSTEM VALUE VALUES
  (950001, 930001, 'A', NULL, 0, clock_timestamp() - interval '2 seconds'),
  (950002, 930001, 'B', 940002, 1000, clock_timestamp() - interval '2 seconds'),
  (950003, 930001, 'C', 940001, 500, clock_timestamp() - interval '2 seconds'),
  (950004, 930002, 'A', 940003, 0, clock_timestamp() - interval '2 seconds');
INSERT INTO global.song_records(id, class_id, user_id) OVERRIDING SYSTEM VALUE VALUES (960001, 910001, 920004);
INSERT INTO global.song_chats(song_record_id, user_id, nickname, message) VALUES (960001, 920004, 'test', 'test');
INSERT INTO global.dashboard_links(class_id, title, url) VALUES (910001, 'test', 'https://example.com');
UPDATE global.users SET mattermost_username = 'victim.one' WHERE id = 920007;
UPDATE global.users SET mattermost_username = 'victim-two' WHERE id = 920008;

-- KST boundaries and session timezone independence, including overnight/weekends.
SET LOCAL TIME ZONE 'UTC';
SELECT pg_temp.assert_true(global.calculate_business_hours_diff('2026-12-21 08:00+09', '2026-12-21 19:00+09') = 9, 'full workday');
SELECT pg_temp.assert_true(global.calculate_business_hours_diff('2026-12-21 17:30+09', '2026-12-22 09:30+09') = 1, 'overnight');
SELECT pg_temp.assert_true(global.calculate_business_hours_diff('2026-12-21 19:00+09', '2026-12-22 08:00+09') = 0, 'night only');
SELECT pg_temp.assert_true(global.calculate_business_hours_diff('2026-12-21 10:00+09', '2026-12-21 09:00+09') = 0, 'reversed');
SELECT pg_temp.assert_true(global.calculate_business_hours_diff('2026-12-18 18:00+09', '2026-12-21 09:00+09') = 18, 'weekends count');
SET LOCAL TIME ZONE 'America/New_York';
SELECT pg_temp.assert_true(global.calculate_business_hours_diff('2026-12-21 17:30+09', '2026-12-22 09:30+09') = 1, 'timezone independent');

SET LOCAL ROLE anon;
SELECT pg_temp.expect_error('SELECT global.place_bid_with_shield(950002, 940001)', '42501');
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000004', true);
SET LOCAL ROLE authenticated;
SELECT pg_temp.assert_true((SELECT count(*) FROM global.classes) = 1, 'class isolation');
SELECT pg_temp.assert_true(NOT EXISTS(SELECT 1 FROM global.users WHERE class_id = 910002), 'user isolation');
SELECT pg_temp.expect_error('SELECT auth_user_id FROM global.users', '42501');
SELECT pg_temp.expect_error('SELECT global.lock_seat_round_for_write(930001)', '42501');
SELECT pg_temp.expect_error('SELECT global.place_bid_with_shield(950004, 940001)', '42501');
SELECT pg_temp.expect_error('SELECT global.place_bid_with_shield(950001, 940002)', '42501');
SELECT pg_temp.expect_error('SELECT global.place_bid_with_shield(950001, 940003)', 'P0001');
SELECT pg_temp.assert_true((global.place_bid_with_shield(950002, 940001)->>'notification_id')::bigint IS NOT NULL, 'successful displacement returns notification id');
SELECT pg_temp.assert_true((SELECT bid_price = 2000 AND group_id = 940001 FROM global.seat_allocations WHERE id = 950002), 'bid sums both balances and increment');
SELECT pg_temp.assert_true((SELECT group_id IS NULL AND bid_price = 0 FROM global.seat_allocations WHERE id = 950003), 'old seat cleared');
SELECT pg_temp.assert_true((SELECT count(*) = 1 AND min(user_id) = 920004 FROM global.seat_bid_histories WHERE round_id = 930001), 'history uses session identity');
SELECT pg_temp.expect_error('SELECT * FROM global.seat_loss_notifications', '42501');
UPDATE global.seat_allocations SET bid_price = 0 WHERE id = 950002;
SELECT pg_temp.assert_true((SELECT bid_price = 2000 FROM global.seat_allocations WHERE id = 950002), 'user cannot directly overwrite bid price');
SELECT pg_temp.expect_error('SELECT global.place_bid_with_shield(950002, 940001)', 'P0001');
RESET ROLE;

SELECT pg_temp.assert_true((SELECT count(*) = 1 FROM global.seat_loss_notifications), 'one event per displaced group');
SELECT pg_temp.assert_true((SELECT class_id = 910001 AND payload->>'previous_group' = 'A2'
  AND payload->'recipients'->0->>'mattermost_username' = 'victim.one'
  AND payload->'recipients'->1->>'mattermost_username' = 'victim-two'
  FROM global.seat_loss_notifications), 'notification snapshots actual displaced members and class');
UPDATE global.users SET mattermost_username = 'renamed.user' WHERE id = 920007;
SELECT pg_temp.assert_true((SELECT payload->'recipients'->0->>'mattermost_username' = 'victim.one'
  FROM global.seat_loss_notifications), 'later profile changes do not corrupt a committed event');
SET LOCAL ROLE service_role;
WITH claimed AS (UPDATE global.seat_loss_notifications SET status = 'sending' WHERE status = 'pending' RETURNING id)
SELECT pg_temp.assert_true((SELECT count(*) FROM claimed) = 1, 'service role claims event');
WITH claimed AS (UPDATE global.seat_loss_notifications SET status = 'sending' WHERE status = 'pending' RETURNING id)
SELECT pg_temp.assert_true((SELECT count(*) FROM claimed) = 0, 'same event cannot be claimed twice');
RESET ROLE;

-- A failed history insert must roll back seat updates as part of the same RPC.
CREATE FUNCTION pg_temp.reject_history() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'simulated history failure' USING ERRCODE = 'check_violation'; END $$;
CREATE TRIGGER test_reject_history BEFORE INSERT ON global.seat_bid_histories FOR EACH ROW EXECUTE FUNCTION pg_temp.reject_history();
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect_error('SELECT global.place_bid_with_shield(950001, 940001)', '23514');
SELECT pg_temp.assert_true((SELECT group_id = 940001 AND bid_price = 2000 FROM global.seat_allocations WHERE id = 950002), 'failed RPC preserved old seat');
SELECT pg_temp.assert_true((SELECT group_id IS NULL FROM global.seat_allocations WHERE id = 950001), 'failed RPC preserved target');
RESET ROLE;
DROP TRIGGER test_reject_history ON global.seat_bid_histories;
SELECT pg_temp.assert_true((SELECT count(*) = 1 FROM global.seat_loss_notifications), 'failed bid leaves no notification');

-- Seat positions are permutations of actual group IDs and do not reset shields.
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000004', true);
SET LOCAL ROLE authenticated;
SELECT global.assign_detailed_seat(950002, 920006, 920004, NULL);
SELECT pg_temp.assert_true((SELECT member_left_id = 920006 AND member_middle_id = 920004 FROM global.seat_allocations WHERE id = 950002), 'member position swap');
SELECT pg_temp.expect_error('SELECT global.assign_detailed_seat(950002, 920004, 920005, NULL)', '23514');
SELECT pg_temp.expect_error('SELECT global.assign_detailed_seat(950002, 920004, 920004, NULL)', '23514');
SELECT pg_temp.expect_error($sql$SELECT global.create_seat_round(910001, 2, 'forbidden', 2, true, ARRAY['A'], '[]')$sql$, '42501');
RESET ROLE;
UPDATE global.seat_rounds SET is_closed = true WHERE id = 930001;
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect_error('SELECT global.place_bid_with_shield(950001, 940001)', 'P0001');
SELECT pg_temp.expect_error('SELECT global.gamble_bid(950002)', 'P0001');
RESET ROLE;
UPDATE global.seat_rounds SET is_closed = false WHERE id = 930001;
UPDATE global.seat_allocations SET is_locked = true WHERE id = 950002;
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect_error('SELECT global.place_bid_with_shield(950001, 940001)', 'P0001');
SELECT pg_temp.expect_error('SELECT global.gamble_bid(950002)', 'P0001');
RESET ROLE;
UPDATE global.seat_allocations SET is_locked = false, bid_price = 0, updated_at = clock_timestamp() - interval '2 seconds' WHERE id = 950002;
SET LOCAL ROLE authenticated;
SELECT pg_temp.assert_true((global.gamble_bid(950002)->'record'->>'bid_price')::integer IN (0, 2500), 'DB chooses gamble result and floors price');
SELECT pg_temp.assert_true((SELECT count(*) = 2 FROM global.seat_bid_histories WHERE round_id = 930001), 'one gamble history per RPC');
SELECT pg_temp.expect_error('SELECT global.gamble_bid(950004)', '42501');
RESET ROLE;
SELECT pg_temp.assert_true((SELECT count(*) = 1 FROM global.seat_loss_notifications), 'gamble does not send seat-loss notifications');

-- Teacher may update students, but may not promote a student to teacher or edit self.
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000003', true);
SET LOCAL ROLE authenticated;
UPDATE global.users SET role = 'song_admin' WHERE id = 920004;
SELECT pg_temp.assert_true((SELECT role = 'song_admin' FROM global.users WHERE id = 920004), 'teacher manages student');
SELECT pg_temp.expect_error($sql$UPDATE global.users SET role = 'teacher' WHERE id = 920004$sql$, '42501');
SELECT pg_temp.expect_error($sql$INSERT INTO global.dashboard_links(class_id,title,url) VALUES(NULL,'forbidden common','https://example.com')$sql$, '42501');
SELECT pg_temp.expect_error($sql$INSERT INTO global.dashboard_links(class_id,title,url) VALUES(910002,'forbidden other class','https://example.com')$sql$, '42501');
INSERT INTO global.dashboard_links(class_id,title,url) VALUES(910001,'teacher own class','https://example.com');
UPDATE global.users SET status = 'INACTIVE' WHERE id = 920003;
SELECT pg_temp.assert_true((SELECT status = 'ACTIVE' FROM global.users WHERE id = 920003), 'teacher cannot manage self');
RESET ROLE;

-- Round creation is atomic, supports single-person groups, and rejects duplicates.
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect_error($sql$SELECT global.create_seat_round(910001, 2, 'invalid class member', 2, true, ARRAY['A'], '[{"group_name":"bad","member_1_id":920005}]')$sql$, '23514');
SELECT pg_temp.assert_true(NOT EXISTS(SELECT 1 FROM global.seat_rounds WHERE class_id = 910001 AND round = 2), 'failed create left no round');
SELECT global.create_seat_round(910001, 2, 'single student', 2, true, ARRAY['A','가'], '[{"group_name":"single","member_1_id":920004}]');
SELECT pg_temp.expect_error($sql$SELECT global.create_seat_round(910001, 3, 'duplicate member', 2, true, ARRAY['A'], '[{"group_name":"first","member_1_id":920004},{"group_name":"second","member_1_id":920004}]')$sql$, '23514');
SELECT pg_temp.assert_true(NOT EXISTS(SELECT 1 FROM global.seat_rounds WHERE class_id = 910001 AND round = 3), 'duplicate member rolls back round');
SELECT global.create_seat_round(910001, 3, 'three students', 3, true, ARRAY['A'], '[{"group_name":"triple","member_1_id":920004,"member_2_id":920006,"member_3_id":920007}]');
SELECT pg_temp.expect_error($sql$SELECT global.create_seat_round(910002, 2, 'other class', 2, true, ARRAY['A'], '[]')$sql$, '42501');
RESET ROLE;

-- Class admins can manage their round's groups and locks without teacher powers.
UPDATE global.users SET role = 'class_admin', auth_user_id = '00000000-0000-0000-0000-000000000006' WHERE id = 920007;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000006', true);
SET LOCAL ROLE authenticated;
INSERT INTO global.seat_groups(round_id, group_name, member_1_id)
  SELECT id, 'class admin group', 920006 FROM global.seat_rounds WHERE class_id = 910001 AND round = 2;
UPDATE global.seat_allocations SET is_locked = true WHERE id = 950001;
SELECT pg_temp.assert_true((SELECT is_locked FROM global.seat_allocations WHERE id = 950001), 'class admin lock');
UPDATE global.seat_rounds SET is_closed = true WHERE id = 930001;
SELECT pg_temp.assert_true((SELECT NOT is_closed FROM global.seat_rounds WHERE id = 930001), 'class admin cannot close round');
SELECT pg_temp.expect_error('SELECT global.delete_seat_round(930001)', '42501');
SELECT pg_temp.expect_error($sql$SELECT global.create_seat_round(910001, 4, 'forbidden', 2, true, ARRAY['A'], '[]')$sql$, '42501');
SELECT pg_temp.expect_error($sql$UPDATE global.users SET role = 'song_admin' WHERE id = 920006$sql$, '42501');
SELECT pg_temp.assert_true(NOT (to_jsonb(p) ? 'member_type'), 'profile RPC no longer returns type') FROM global.current_profile() p;
RESET ROLE;

-- Last administrator protection works for both update and delete.
SELECT pg_temp.assert_true(NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema = 'global' AND table_name = 'users' AND column_name = 'member_type'), 'member_type column removed');
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000003', true);
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect_error($sql$UPDATE global.users SET role = 'teacher' WHERE id = 920004$sql$, '42501');
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);
SET LOCAL ROLE authenticated;
UPDATE global.users SET role = 'teacher', status = 'INACTIVE' WHERE id = 920004;
SELECT pg_temp.assert_true((SELECT role = 'teacher' FROM global.users WHERE id = 920004), 'super admin may grant teacher role');
UPDATE global.users SET role = 'user', status = 'ACTIVE' WHERE id = 920004;
INSERT INTO global.dashboard_links(class_id,title,url) VALUES(NULL,'common','https://example.com');
SELECT pg_temp.assert_true(EXISTS(SELECT 1 FROM global.dashboard_links WHERE class_id IS NULL AND title = 'common'), 'super admin creates common link');
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000005', true);
SET LOCAL ROLE authenticated;
SELECT pg_temp.assert_true(EXISTS(SELECT 1 FROM global.dashboard_links WHERE class_id IS NULL AND title = 'common'), 'common link visible in another class');
SELECT pg_temp.expect_error($sql$INSERT INTO global.dashboard_links(class_id,title,url) VALUES(NULL,'forbidden user','https://example.com')$sql$, '42501');
DELETE FROM global.dashboard_links WHERE class_id IS NULL;
SELECT pg_temp.assert_true(EXISTS(SELECT 1 FROM global.dashboard_links WHERE class_id IS NULL AND title = 'common'), 'user cannot delete common link');
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);
SET LOCAL ROLE authenticated;
UPDATE global.users SET status = 'INACTIVE' WHERE id = 920002;
SELECT pg_temp.assert_true((SELECT status = 'ACTIVE' FROM global.users WHERE id = 920002), 'super admin cannot edit equal role');
RESET ROLE;

UPDATE global.users SET status = 'INACTIVE' WHERE id = 920002;
SELECT pg_temp.expect_error($sql$UPDATE global.users SET status = 'INACTIVE' WHERE id = 920001$sql$, '23514');
SELECT pg_temp.expect_error('DELETE FROM global.users WHERE id = 920001', '23514');

UPDATE global.seat_allocations SET is_locked = false, updated_at = clock_timestamp() - interval '2 seconds' WHERE id = 950001;
SET LOCAL ROLE authenticated;
SELECT pg_temp.assert_true(global.place_bid_with_shield(950001, 940002)->>'notification_id' IS NULL, 'empty seat bid has no notification');
RESET ROLE;
SELECT pg_temp.assert_true((SELECT count(*) = 1 FROM global.seat_loss_notifications), 'empty seat placement leaves notification count unchanged');

-- Link reorder is atomic, complete, scoped and authenticated.
DELETE FROM global.dashboard_links;
INSERT INTO global.dashboard_links(id,class_id,title,url,display_order) OVERRIDING SYSTEM VALUE VALUES
  (970001,910001,'first','https://example.com',10),
  (970002,910001,'second','https://example.com',20),
  (970003,910002,'other','https://example.com',10),
  (970004,NULL,'common first','https://example.com',10),
  (970005,NULL,'common second','https://example.com',20);
SET LOCAL ROLE anon;
SELECT pg_temp.expect_error('SELECT global.reorder_dashboard_links(910001, ARRAY[970002,970001]::bigint[])', '42501');
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000004', true);
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect_error('SELECT global.reorder_dashboard_links(910001, ARRAY[970002,970001]::bigint[])', '42501');
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000003', true);
SET LOCAL ROLE authenticated;
SELECT global.reorder_dashboard_links(910001, ARRAY[970002,970001]::bigint[]);
SELECT pg_temp.assert_true((SELECT array_agg(id ORDER BY display_order) = ARRAY[970002,970001]::bigint[] FROM global.dashboard_links WHERE class_id=910001), 'teacher reorders own scope');
SELECT pg_temp.expect_error('SELECT global.reorder_dashboard_links(NULL, ARRAY[970005,970004]::bigint[])', '42501');
SELECT pg_temp.expect_error('SELECT global.reorder_dashboard_links(910002, ARRAY[970003]::bigint[])', '42501');
SELECT pg_temp.expect_error('SELECT global.reorder_dashboard_links(910001, ARRAY[970001]::bigint[])', '22023');
SELECT pg_temp.expect_error('SELECT global.reorder_dashboard_links(910001, ARRAY[970001,970001]::bigint[])', '22023');
SELECT pg_temp.expect_error('SELECT global.reorder_dashboard_links(910001, ARRAY[970001,970003]::bigint[])', '22023');
SELECT pg_temp.expect_error('SELECT global.reorder_dashboard_links(910001, ARRAY[970001,999999]::bigint[])', '22023');
SELECT pg_temp.expect_error('SELECT global.reorder_dashboard_links(910001, ARRAY[970001,NULL]::bigint[])', '22023');
SELECT pg_temp.expect_error('SELECT global.reorder_dashboard_links(910001, ARRAY[]::bigint[])', '22023');
SELECT pg_temp.assert_true((SELECT display_order=1 FROM global.dashboard_links WHERE id=970002), 'invalid lists leave order unchanged');
RESET ROLE;
UPDATE global.users SET status='INACTIVE' WHERE id=920003;
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect_error('SELECT global.reorder_dashboard_links(910001, ARRAY[970001,970002]::bigint[])', '42501');
RESET ROLE;
UPDATE global.users SET status='ACTIVE' WHERE id=920003;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);
SET LOCAL ROLE authenticated;
SELECT global.reorder_dashboard_links(NULL, ARRAY[970005,970004]::bigint[]);
SELECT global.reorder_dashboard_links(910002, ARRAY[970003]::bigint[]);
SELECT pg_temp.assert_true((SELECT array_agg(id ORDER BY display_order) = ARRAY[970005,970004]::bigint[] FROM global.dashboard_links WHERE class_id IS NULL), 'super reorders common links');
SELECT pg_temp.assert_true((SELECT display_order=1 FROM global.dashboard_links WHERE id=970002), 'other scopes retain order');
RESET ROLE;

-- Archiving keeps reads available and blocks writes even with owner privileges.
UPDATE global.classes SET status = 'ARCHIVED' WHERE id = 910001;
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect_error('SELECT global.reorder_dashboard_links(910001, ARRAY[970001,970002]::bigint[])', '42501');
RESET ROLE;
SELECT pg_temp.expect_error($sql$UPDATE global.users SET status = 'INACTIVE' WHERE id = 920004$sql$, '23514');
SELECT pg_temp.expect_error($sql$UPDATE global.dashboard_links SET title = 'changed' WHERE class_id = 910001$sql$, '23514');
SELECT pg_temp.expect_error('UPDATE global.seat_rounds SET is_closed = true WHERE id = 930001', '23514');
SELECT pg_temp.expect_error($sql$UPDATE global.seat_groups SET group_name = 'changed' WHERE id = 940001$sql$, '23514');
SELECT pg_temp.expect_error('UPDATE global.seat_allocations SET bid_price = 50 WHERE id = 950001', '23514');
SELECT pg_temp.expect_error($sql$UPDATE global.song_records SET status = 'singing' WHERE id = 960001$sql$, '23514');
SELECT pg_temp.expect_error($sql$INSERT INTO global.song_chats(song_record_id, user_id, nickname, message) VALUES (960001, 920004, 'test', 'blocked')$sql$, '23514');
SELECT pg_temp.expect_error('DELETE FROM global.dashboard_links WHERE class_id = 910001', '23514');
SELECT pg_temp.expect_error('UPDATE global.users SET class_id = 910002 WHERE id = 920004', '23514');
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000004', true);
SET LOCAL ROLE authenticated;
SELECT pg_temp.assert_true((SELECT count(*) FROM global.song_records WHERE id = 960001) = 1, 'archived reads retained');
SELECT pg_temp.expect_error('SELECT global.place_bid_with_shield(950001, 940001)', '23514');
RESET ROLE;
ROLLBACK;
