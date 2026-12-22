-- Run after the preceding numbered SQL file.
BEGIN;

-- Enforce read-only archived classes even for direct API and service-role writes.
-- Lock the class while writing so an archive cannot race a data mutation.
-- The initial migration installed an updated_at trigger without its column.
ALTER TABLE global.users ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();

CREATE FUNCTION global.enforce_active_class_write()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  row_data jsonb;
  class_ids bigint[] := ARRAY[]::bigint[];
  target_class_id bigint;
  class_status text;
BEGIN
  FOR row_data IN
    SELECT value FROM jsonb_array_elements(
      CASE TG_OP
        WHEN 'INSERT' THEN jsonb_build_array(to_jsonb(NEW))
        WHEN 'DELETE' THEN jsonb_build_array(to_jsonb(OLD))
        ELSE jsonb_build_array(to_jsonb(OLD), to_jsonb(NEW))
      END
    )
  LOOP
    CASE TG_TABLE_NAME
      WHEN 'users', 'dashboard_links', 'seat_rounds', 'song_records' THEN
        target_class_id := (row_data->>'class_id')::bigint;
      WHEN 'seat_groups', 'seat_allocations', 'seat_bid_histories' THEN
        SELECT r.class_id INTO target_class_id
        FROM global.seat_rounds AS r
        WHERE r.id = (row_data->>'round_id')::bigint;
      WHEN 'song_chats' THEN
        SELECT s.class_id INTO target_class_id
        FROM global.song_records AS s
        WHERE s.id = (row_data->>'song_record_id')::bigint;
      ELSE
        RAISE EXCEPTION 'Unsupported class-scoped table';
    END CASE;
    IF target_class_id IS NOT NULL THEN
      class_ids := array_append(class_ids, target_class_id);
    END IF;
  END LOOP;

  -- Stable order also handles moves between classes without lock inversion.
  FOR target_class_id IN SELECT DISTINCT unnest(class_ids) ORDER BY 1
  LOOP
    SELECT c.status INTO class_status
    FROM global.classes AS c WHERE c.id = target_class_id
    FOR SHARE;
    IF class_status IS DISTINCT FROM 'ACTIVE' THEN
      RAISE EXCEPTION 'Archived or missing classes are read-only'
        USING ERRCODE = 'check_violation';
    END IF;
  END LOOP;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION global.enforce_active_class_write() FROM PUBLIC, anon, authenticated;

DO $$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'users', 'dashboard_links', 'seat_rounds', 'seat_groups',
    'seat_allocations', 'seat_bid_histories', 'song_records', 'song_chats'
  ] LOOP
    EXECUTE format(
      'CREATE TRIGGER enforce_active_class_write BEFORE INSERT OR UPDATE OR DELETE ON global.%I FOR EACH ROW EXECUTE FUNCTION global.enforce_active_class_write()',
      table_name
    );
  END LOOP;
END;
$$;

COMMIT;
