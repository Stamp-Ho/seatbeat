BEGIN;

CREATE TABLE global.seat_loss_notifications (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  bid_history_id bigint NOT NULL UNIQUE REFERENCES global.seat_bid_histories(id) ON DELETE CASCADE,
  class_id bigint NOT NULL REFERENCES global.classes(id),
  payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sending', 'sent', 'skipped', 'failed')),
  failure_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz
);
ALTER TABLE global.seat_loss_notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON global.seat_loss_notifications FROM PUBLIC, anon, authenticated;
GRANT ALL ON global.seat_loss_notifications TO service_role;
GRANT USAGE, SELECT ON SEQUENCE global.seat_loss_notifications_id_seq TO service_role;

CREATE FUNCTION global.queue_seat_loss_notification()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  class_row global.classes;
  recipients jsonb;
  actor_name text;
BEGIN
  IF NEW.method <> 'BID' OR NEW.prev_group_name IS NULL THEN RETURN NEW; END IF;
  SELECT c.* INTO class_row FROM global.classes c
    JOIN global.seat_rounds r ON r.class_id = c.id WHERE r.id = NEW.round_id;
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'user_id', u.id, 'username', u.username, 'mattermost_username', u.mattermost_username
  ) ORDER BY u.id), '[]'::jsonb) INTO recipients
  FROM global.seat_groups g JOIN global.users u
    ON u.id = ANY(ARRAY[g.member_1_id, g.member_2_id, g.member_3_id])
  WHERE g.round_id = NEW.round_id AND g.group_name = NEW.prev_group_name
    AND u.class_id = class_row.id AND u.status = 'ACTIVE';
  SELECT username INTO actor_name FROM global.users WHERE id = NEW.user_id;
  INSERT INTO global.seat_loss_notifications(bid_history_id, class_id, payload) VALUES (
    NEW.id, class_row.id, jsonb_build_object(
      'generation', class_row.generation, 'class_number', class_row.class_number, 'class_id', class_row.id,
      'seat_code', NEW.seat_code, 'actor', actor_name, 'previous_group', NEW.prev_group_name,
      'next_group', NEW.next_group_name, 'bid_price', NEW.bid_price, 'recipients', recipients
    )
  );
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION global.queue_seat_loss_notification() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER seat_bid_histories_queue_notification AFTER INSERT ON global.seat_bid_histories
  FOR EACH ROW EXECUTE FUNCTION global.queue_seat_loss_notification();

CREATE OR REPLACE FUNCTION global.place_bid_with_shield(p_allocation_id bigint, p_next_group_id bigint)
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
  history_id bigint;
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
      price_change, new_price, 'BID') RETURNING id INTO history_id;
  RETURN result || jsonb_build_object('notification_id',
    (SELECT n.id FROM global.seat_loss_notifications n WHERE n.bid_history_id = history_id));
END;
$$;


NOTIFY pgrst, 'reload schema';
COMMIT;
