-- Run after the preceding numbered SQL file.
BEGIN;

-- A partially filled final group is valid; empty slots are NULL, never users.
ALTER TABLE global.seat_groups DROP CONSTRAINT IF EXISTS ck_seat_groups_distinct_members;
ALTER TABLE global.seat_groups ADD CONSTRAINT ck_seat_groups_distinct_members CHECK (
  (member_2_id IS NULL OR member_1_id <> member_2_id)
  AND (member_3_id IS NULL OR member_1_id <> member_3_id)
  AND (member_2_id IS NULL OR member_3_id IS NULL OR member_2_id <> member_3_id)
);

CREATE OR REPLACE FUNCTION global.validate_seat_group()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  seat_round global.seat_rounds;
  member_id bigint;
BEGIN
  SELECT * INTO seat_round FROM global.seat_rounds WHERE id = NEW.round_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Seat round does not exist' USING ERRCODE = 'foreign_key_violation'; END IF;
  IF (seat_round.people_per_group = 2 AND NEW.member_3_id IS NOT NULL)
    OR (NEW.member_2_id IS NULL AND NEW.member_3_id IS NOT NULL) THEN
    RAISE EXCEPTION 'Invalid group size or member order' USING ERRCODE = 'check_violation';
  END IF;
  FOREACH member_id IN ARRAY ARRAY[NEW.member_1_id, NEW.member_2_id, NEW.member_3_id] LOOP
    IF member_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM global.users u WHERE u.id = member_id AND u.class_id = seat_round.class_id
        AND u.status = 'ACTIVE' AND u.member_type = 'STUDENT'
    ) THEN
      RAISE EXCEPTION 'Group members must be active students in the round class' USING ERRCODE = 'check_violation';
    END IF;
  END LOOP;
  IF EXISTS (
    SELECT 1 FROM global.seat_groups g WHERE g.round_id = NEW.round_id AND g.id <> NEW.id
      AND ARRAY[g.member_1_id, g.member_2_id, g.member_3_id]
        && ARRAY[NEW.member_1_id, NEW.member_2_id, NEW.member_3_id]
  ) THEN RAISE EXCEPTION 'A student can belong to only one group per round' USING ERRCODE = 'check_violation'; END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION global.create_seat_round(
  p_class_id bigint, p_round integer, p_title text, p_people_per_group integer,
  p_is_gamble_enabled boolean, p_seat_codes text[], p_initial_groups jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor record;
  class_status text;
  seat_round global.seat_rounds;
  item jsonb;
BEGIN
  SELECT * INTO actor FROM global.current_profile();
  IF actor.id IS NULL OR actor.status <> 'ACTIVE'
    OR actor.role NOT IN ('super_admin', 'teacher')
    OR (actor.role <> 'super_admin' AND actor.class_id IS DISTINCT FROM p_class_id) THEN
    RAISE EXCEPTION '회차를 생성할 권한이 없습니다.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT status INTO class_status FROM global.classes WHERE id = p_class_id FOR SHARE;
  IF class_status IS DISTINCT FROM 'ACTIVE' THEN RAISE EXCEPTION '활성 반을 선택해 주세요.' USING ERRCODE = 'check_violation'; END IF;
  IF p_round IS NULL OR p_round < 1 OR p_title IS NULL OR length(trim(p_title)) NOT BETWEEN 1 AND 120
    OR p_people_per_group IS NULL OR p_people_per_group NOT IN (2, 3)
    OR p_is_gamble_enabled IS NULL OR p_seat_codes IS NULL OR cardinality(p_seat_codes) NOT BETWEEN 1 AND 100
    OR EXISTS (SELECT 1 FROM unnest(p_seat_codes) code WHERE code IS NULL OR length(trim(code)) NOT BETWEEN 1 AND 20)
    OR p_initial_groups IS NULL OR jsonb_typeof(p_initial_groups) <> 'array' THEN
    RAISE EXCEPTION '잘못된 회차 설정입니다.' USING ERRCODE = 'check_violation';
  END IF;
  INSERT INTO global.seat_rounds(class_id, round, title, people_per_group, is_gamble_enabled)
    VALUES(p_class_id, p_round, trim(p_title), p_people_per_group, p_is_gamble_enabled) RETURNING * INTO seat_round;
  INSERT INTO global.seat_allocations(round_id, seat_code)
    SELECT seat_round.id, trim(code) FROM unnest(p_seat_codes) code;
  FOR item IN SELECT value FROM jsonb_array_elements(p_initial_groups) LOOP
    INSERT INTO global.seat_groups(round_id, group_name, member_1_id, member_2_id, member_3_id)
      VALUES(seat_round.id, item->>'group_name', (item->>'member_1_id')::bigint,
        (item->>'member_2_id')::bigint, (item->>'member_3_id')::bigint);
  END LOOP;
  RETURN to_jsonb(seat_round);
END $$;

-- Admin writes remain governed by RLS, including direct REST access.
GRANT INSERT, UPDATE, DELETE ON global.seat_allocations TO authenticated;
CREATE POLICY seat_allocations_manage_admin ON global.seat_allocations
  FOR ALL TO authenticated
  USING (EXISTS (
    SELECT 1 FROM global.seat_rounds r JOIN global.current_profile() p ON p.status = 'ACTIVE'
    WHERE r.id = seat_allocations.round_id AND (
      p.role = 'super_admin' OR (p.role IN ('teacher', 'class_admin') AND p.class_id = r.class_id)
    )
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM global.seat_rounds r JOIN global.current_profile() p ON p.status = 'ACTIVE'
    WHERE r.id = seat_allocations.round_id AND (
      p.role = 'super_admin' OR (p.role IN ('teacher', 'class_admin') AND p.class_id = r.class_id)
    )
  ));

CREATE FUNCTION global.assign_detailed_seat(
  p_allocation_id bigint, p_member_left_id bigint, p_member_middle_id bigint, p_member_right_id bigint
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor record;
  seat_round global.seat_rounds;
  target global.seat_allocations;
  seat_group global.seat_groups;
  group_members bigint[];
  requested_members bigint[];
  round_id bigint;
  result jsonb;
BEGIN
  SELECT a.round_id INTO round_id FROM global.seat_allocations a WHERE a.id = p_allocation_id;
  IF NOT FOUND THEN RAISE EXCEPTION '좌석을 찾을 수 없습니다.'; END IF;
  seat_round := global.lock_seat_round_for_write(round_id);
  SELECT * INTO actor FROM global.current_profile();
  SELECT * INTO target FROM global.seat_allocations WHERE id = p_allocation_id FOR UPDATE;
  SELECT * INTO seat_group FROM global.seat_groups WHERE id = target.group_id FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION '그룹이 배정되지 않은 좌석입니다.'; END IF;
  IF actor.role NOT IN ('super_admin', 'teacher', 'class_admin')
    AND actor.id IS DISTINCT FROM seat_group.member_1_id
    AND actor.id IS DISTINCT FROM seat_group.member_2_id
    AND actor.id IS DISTINCT FROM seat_group.member_3_id THEN
    RAISE EXCEPTION '본인 그룹의 좌석만 변경할 수 있습니다.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT array_agg(id ORDER BY id) INTO group_members FROM unnest(
    ARRAY[seat_group.member_1_id, seat_group.member_2_id, seat_group.member_3_id]) id WHERE id IS NOT NULL;
  SELECT array_agg(id ORDER BY id) INTO requested_members FROM unnest(
    ARRAY[p_member_left_id, p_member_middle_id, p_member_right_id]) id WHERE id IS NOT NULL;
  IF group_members IS DISTINCT FROM requested_members THEN
    RAISE EXCEPTION '그룹 구성원을 유지한 채 좌석 위치만 변경할 수 있습니다.' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE global.seat_allocations SET member_left_id = p_member_left_id,
    member_middle_id = p_member_middle_id, member_right_id = p_member_right_id
    WHERE id = target.id RETURNING to_jsonb(seat_allocations.*) INTO result;
  -- Position changes do not reset the bidding shield timer.
  RETURN result;
END $$;

CREATE FUNCTION global.delete_seat_round(p_round_id bigint)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE actor record;
BEGIN
  PERFORM global.lock_seat_round_for_write(p_round_id, true);
  SELECT * INTO actor FROM global.current_profile();
  IF actor.role NOT IN ('super_admin', 'teacher') THEN
    RAISE EXCEPTION '회차를 삭제할 권한이 없습니다.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  DELETE FROM global.seat_bid_histories WHERE round_id = p_round_id;
  DELETE FROM global.seat_allocations WHERE round_id = p_round_id;
  DELETE FROM global.seat_groups WHERE round_id = p_round_id;
  DELETE FROM global.seat_rounds WHERE id = p_round_id;
END $$;

REVOKE ALL ON FUNCTION global.create_seat_round(bigint, integer, text, integer, boolean, text[], jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION global.assign_detailed_seat(bigint, bigint, bigint, bigint) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION global.delete_seat_round(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION global.create_seat_round(bigint, integer, text, integer, boolean, text[], jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION global.assign_detailed_seat(bigint, bigint, bigint, bigint) TO authenticated;
GRANT EXECUTE ON FUNCTION global.delete_seat_round(bigint) TO authenticated;

COMMIT;
