-- Run after the preceding numbered SQL file.
BEGIN;

-- Daily 09:00-18:00 in KST, including weekends, matching the original rules.
-- Work in local timestamps, never re-interpret a local time as timestamptz.
CREATE FUNCTION global.calculate_business_hours_diff(p_start_at timestamptz, p_end_at timestamptz)
RETURNS numeric
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
SET search_path = ''
AS $$
  WITH local_times AS (
    SELECT p_start_at AT TIME ZONE 'Asia/Seoul' AS s,
           p_end_at AT TIME ZONE 'Asia/Seoul' AS e
  )
  SELECT CASE WHEN e <= s THEN 0 ELSE GREATEST(0,
    (e::date - s::date) * 9
    + LEAST(9, GREATEST(0, EXTRACT(EPOCH FROM (e::time - TIME '09:00')) / 3600))
    - LEAST(9, GREATEST(0, EXTRACT(EPOCH FROM (s::time - TIME '09:00')) / 3600))
  ) END FROM local_times;
$$;

CREATE UNIQUE INDEX uq_seat_allocations_round_group
  ON global.seat_allocations(round_id, group_id) WHERE group_id IS NOT NULL;

-- Internal guard: serialize mutations within a round to avoid crossed-move
-- deadlocks and prevent two concurrent bids by one group taking two seats.
CREATE FUNCTION global.lock_seat_round_for_write(p_round_id bigint, p_admin_only boolean DEFAULT false)
RETURNS global.seat_rounds
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor record;
  seat_round global.seat_rounds;
  class_status text;
BEGIN
  SELECT * INTO actor FROM global.current_profile();
  IF actor.id IS NULL OR actor.status <> 'ACTIVE' THEN
    RAISE EXCEPTION '로그인이 필요합니다.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT * INTO seat_round FROM global.seat_rounds WHERE id = p_round_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION '회차를 찾을 수 없습니다.'; END IF;
  IF (actor.role <> 'super_admin' AND actor.class_id IS DISTINCT FROM seat_round.class_id)
    OR (p_admin_only AND actor.role NOT IN ('super_admin', 'teacher', 'class_admin')) THEN
    RAISE EXCEPTION '해당 반의 좌석을 변경할 권한이 없습니다.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT status INTO class_status FROM global.classes WHERE id = seat_round.class_id FOR SHARE;
  IF class_status IS DISTINCT FROM 'ACTIVE' THEN
    RAISE EXCEPTION '아카이브된 반은 변경할 수 없습니다.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN seat_round;
END;
$$;

CREATE FUNCTION global.place_bid_with_shield(p_allocation_id bigint, p_next_group_id bigint)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor record;
  seat_round global.seat_rounds;
  target global.seat_allocations;
  current_seat global.seat_allocations;
  next_group global.seat_groups;
  previous_name text;
  round_id bigint;
  elapsed_hours numeric;
  price_change integer;
  new_price integer;
  result jsonb;
BEGIN
  SELECT a.round_id INTO round_id FROM global.seat_allocations a WHERE a.id = p_allocation_id;
  IF NOT FOUND THEN RAISE EXCEPTION '존재하지 않는 좌석입니다.'; END IF;
  seat_round := global.lock_seat_round_for_write(round_id);
  SELECT * INTO actor FROM global.current_profile();
  SELECT * INTO target FROM global.seat_allocations WHERE id = p_allocation_id FOR UPDATE;
  IF seat_round.is_closed OR target.is_locked THEN
    RAISE EXCEPTION '입찰이 마감되었거나 잠긴 좌석입니다.';
  END IF;
  IF clock_timestamp() - target.updated_at < INTERVAL '1 second' THEN
    RAISE EXCEPTION '너무 빠른 요청입니다. 잠시 후 다시 시도해 주세요.';
  END IF;
  SELECT * INTO next_group FROM global.seat_groups
    WHERE id = p_next_group_id AND seat_groups.round_id = seat_round.id FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION '해당 회차의 그룹이 아닙니다.'; END IF;
  IF actor.role NOT IN ('super_admin', 'teacher', 'class_admin')
    AND actor.id IS DISTINCT FROM next_group.member_1_id
    AND actor.id IS DISTINCT FROM next_group.member_2_id
    AND actor.id IS DISTINCT FROM next_group.member_3_id THEN
    RAISE EXCEPTION '본인 그룹만 입찰할 수 있습니다.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF target.seat_code IN ('가', '나', '다')
    AND (next_group.member_2_id IS NOT NULL OR next_group.member_3_id IS NOT NULL) THEN
    RAISE EXCEPTION '가/나/다 구역은 1인 팀만 입찰 가능합니다.';
  END IF;
  SELECT * INTO current_seat FROM global.seat_allocations a
    WHERE a.round_id = seat_round.id AND a.group_id = p_next_group_id FOR UPDATE;
  IF current_seat.id = target.id THEN RAISE EXCEPTION '이미 해당 좌석에 배정되어 있습니다.'; END IF;
  IF current_seat.is_locked THEN RAISE EXCEPTION '기존 좌석이 잠겨 있어 이동할 수 없습니다.'; END IF;

  elapsed_hours := global.calculate_business_hours_diff(target.updated_at, clock_timestamp());
  price_change := CASE WHEN target.group_id IS NULL THEN 0 ELSE 500 END
    + CASE WHEN elapsed_hours < 1 THEN 0 WHEN elapsed_hours < 2 THEN 500
           WHEN elapsed_hours < 3 THEN 1000 ELSE 1500 END;
  new_price := COALESCE(current_seat.bid_price, 0) + target.bid_price + price_change;
  SELECT group_name INTO previous_name FROM global.seat_groups WHERE id = target.group_id;

  IF current_seat.id IS NOT NULL THEN
    UPDATE global.seat_allocations SET group_id = NULL, member_left_id = NULL,
      member_middle_id = NULL, member_right_id = NULL, bid_price = 0, updated_at = clock_timestamp()
      WHERE id = current_seat.id;
  END IF;
  UPDATE global.seat_allocations SET group_id = next_group.id,
    member_left_id = next_group.member_1_id, member_middle_id = next_group.member_2_id,
    member_right_id = next_group.member_3_id, bid_price = new_price, updated_at = clock_timestamp()
    WHERE id = target.id RETURNING to_jsonb(seat_allocations.*) INTO result;
  INSERT INTO global.seat_bid_histories
    (round_id, seat_code, user_id, prev_group_name, next_group_name, price_change, bid_price, method)
    VALUES (seat_round.id, target.seat_code, actor.id, previous_name, next_group.group_name,
      price_change, new_price, 'BID');
  RETURN result;
END;
$$;

CREATE FUNCTION global.gamble_bid(p_allocation_id bigint)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor record;
  seat_round global.seat_rounds;
  target global.seat_allocations;
  seat_group global.seat_groups;
  round_id bigint;
  price_change integer;
  new_price integer;
  is_win boolean;
  result jsonb;
BEGIN
  SELECT a.round_id INTO round_id FROM global.seat_allocations a WHERE a.id = p_allocation_id;
  IF NOT FOUND THEN RAISE EXCEPTION '존재하지 않는 좌석입니다.'; END IF;
  seat_round := global.lock_seat_round_for_write(round_id);
  SELECT * INTO actor FROM global.current_profile();
  SELECT * INTO target FROM global.seat_allocations WHERE id = p_allocation_id FOR UPDATE;
  IF seat_round.is_closed OR target.is_locked OR NOT seat_round.is_gamble_enabled THEN
    RAISE EXCEPTION '마감·잠금 또는 행운뽑기가 비활성화된 좌석입니다.';
  END IF;
  IF clock_timestamp() - target.updated_at < INTERVAL '1 second' THEN
    RAISE EXCEPTION '너무 빠른 요청입니다. 잠시 후 다시 시도해 주세요.';
  END IF;
  SELECT * INTO seat_group FROM global.seat_groups
    WHERE id = target.group_id AND seat_groups.round_id = seat_round.id FOR SHARE;
  IF NOT FOUND OR seat_group.gamble_locked THEN RAISE EXCEPTION '행운뽑기를 할 수 없는 그룹입니다.'; END IF;
  IF actor.role NOT IN ('super_admin', 'teacher', 'class_admin')
    AND actor.id IS DISTINCT FROM seat_group.member_1_id
    AND actor.id IS DISTINCT FROM seat_group.member_2_id
    AND actor.id IS DISTINCT FROM seat_group.member_3_id THEN
    RAISE EXCEPTION '본인 그룹만 행운뽑기를 할 수 있습니다.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  -- Preserve the current application's 20% +2500 / 80% -500 distribution.
  is_win := random() < 0.2;
  price_change := CASE WHEN is_win THEN 2500 ELSE -500 END;
  new_price := GREATEST(0, target.bid_price + price_change);
  UPDATE global.seat_allocations SET bid_price = new_price, updated_at = clock_timestamp()
    WHERE id = target.id RETURNING to_jsonb(seat_allocations.*) INTO result;
  INSERT INTO global.seat_bid_histories
    (round_id, seat_code, user_id, prev_group_name, next_group_name, price_change, bid_price, method)
    VALUES (seat_round.id, target.seat_code, actor.id, seat_group.group_name, seat_group.group_name,
      new_price - target.bid_price, new_price, 'GAMBLE');
  RETURN jsonb_build_object('record', result, 'isWin', is_win);
END;
$$;

REVOKE ALL ON FUNCTION global.calculate_business_hours_diff(timestamptz, timestamptz) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION global.lock_seat_round_for_write(bigint, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION global.place_bid_with_shield(bigint, bigint) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION global.gamble_bid(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION global.calculate_business_hours_diff(timestamptz, timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION global.place_bid_with_shield(bigint, bigint) TO authenticated;
GRANT EXECUTE ON FUNCTION global.gamble_bid(bigint) TO authenticated;

COMMIT;
