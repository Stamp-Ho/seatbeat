BEGIN;

-- Reorder one complete scope atomically, retaining the caller's RLS policies.
CREATE OR REPLACE FUNCTION global.reorder_dashboard_links(p_class_id bigint, p_link_ids bigint[])
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_profile record;
  v_status text;
  v_ids bigint[];
BEGIN
  SELECT * INTO v_profile FROM global.current_profile();
  IF v_profile.status IS DISTINCT FROM 'ACTIVE'
     OR v_profile.role NOT IN ('super_admin', 'teacher')
     OR (v_profile.role = 'teacher' AND
       (p_class_id IS NULL OR p_class_id IS DISTINCT FROM v_profile.class_id)) THEN
    RAISE EXCEPTION '링크 순서를 변경할 권한이 없습니다.' USING ERRCODE = '42501';
  END IF;

  IF p_class_id IS NOT NULL THEN
    SELECT status INTO v_status FROM global.classes WHERE id = p_class_id;
    IF v_status IS DISTINCT FROM 'ACTIVE' THEN
      RAISE EXCEPTION '활성 반의 링크만 변경할 수 있습니다.' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF p_link_ids IS NULL OR cardinality(p_link_ids) = 0
     OR array_ndims(p_link_ids) IS DISTINCT FROM 1
     OR EXISTS (SELECT 1 FROM unnest(p_link_ids) id WHERE id IS NULL OR id < 1)
     OR cardinality(p_link_ids) <> (SELECT count(DISTINCT id) FROM unnest(p_link_ids) id) THEN
    RAISE EXCEPTION '올바르지 않은 링크 목록입니다.' USING ERRCODE = '22023';
  END IF;

  -- Also serialize insert/delete, so validation and update use one complete list.
  LOCK TABLE global.dashboard_links IN SHARE ROW EXCLUSIVE MODE;
  SELECT array_agg(id ORDER BY id) INTO v_ids
    FROM global.dashboard_links WHERE class_id IS NOT DISTINCT FROM p_class_id;
  IF v_ids IS DISTINCT FROM (SELECT array_agg(id ORDER BY id) FROM unnest(p_link_ids) id) THEN
    RAISE EXCEPTION '목록이 변경되었습니다. 새로고침 후 다시 시도해 주세요.' USING ERRCODE = '22023';
  END IF;

  UPDATE global.dashboard_links AS link
    SET display_order = ordered.position::integer
    FROM unnest(p_link_ids) WITH ORDINALITY AS ordered(id, position)
    WHERE link.id = ordered.id AND link.class_id IS NOT DISTINCT FROM p_class_id;
END;
$$;

REVOKE ALL ON FUNCTION global.reorder_dashboard_links(bigint, bigint[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION global.reorder_dashboard_links(bigint, bigint[]) TO authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
