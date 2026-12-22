BEGIN;

-- Upgrade an existing database without deleting users or application data.
-- current_profile return shape changes; its dependent policies are restored below.
DROP TRIGGER IF EXISTS users_enforce_member_type_manager ON global.users;
DROP FUNCTION IF EXISTS global.enforce_member_type_manager();
DROP FUNCTION global.current_profile() CASCADE;
ALTER TABLE global.users DROP COLUMN IF EXISTS member_type;

CREATE FUNCTION global.current_profile()
RETURNS TABLE (
  id bigint,
  class_id bigint,
  username text,
  role text,
  mattermost_username text,
  status text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    u.id,
    u.class_id,
    u.username::text,
    u.role::text,
    u.mattermost_username,
    u.status::text
  FROM global.users AS u
  WHERE u.auth_user_id = auth.uid()
  LIMIT 1
$$;

REVOKE ALL ON FUNCTION global.current_profile() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION global.current_profile() TO authenticated;


DROP POLICY IF EXISTS classes_select_scoped ON global.classes;
CREATE POLICY classes_select_scoped ON global.classes
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM global.current_profile() AS p
      WHERE p.status = 'ACTIVE'
        AND (p.role = 'super_admin' OR p.class_id = classes.id)
    )
  );

DROP POLICY IF EXISTS classes_insert_super_admin ON global.classes;
CREATE POLICY classes_insert_super_admin ON global.classes
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM global.current_profile() AS p
      WHERE p.status = 'ACTIVE' AND p.role = 'super_admin'
    )
  );

DROP POLICY IF EXISTS classes_update_super_admin ON global.classes;
CREATE POLICY classes_update_super_admin ON global.classes
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM global.current_profile() AS p
      WHERE p.status = 'ACTIVE' AND p.role = 'super_admin'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM global.current_profile() AS p
      WHERE p.status = 'ACTIVE' AND p.role = 'super_admin'
    )
  );

DROP POLICY IF EXISTS users_select_scoped ON global.users;
CREATE POLICY users_select_scoped ON global.users
  FOR SELECT TO authenticated
  USING (
    auth_user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM global.current_profile() AS p
      WHERE p.status = 'ACTIVE'
        AND (
          p.role = 'super_admin'
          OR (p.role = 'teacher' AND p.class_id = users.class_id)
          OR (p.class_id = users.class_id AND users.status = 'ACTIVE')
        )
    )
  );

DROP POLICY IF EXISTS users_insert_admin ON global.users;
CREATE POLICY users_insert_admin ON global.users
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM global.current_profile() AS p
      WHERE p.status = 'ACTIVE'
        AND (
          p.role = 'super_admin'
          OR (
            p.role = 'teacher'
            AND p.class_id = users.class_id
            AND users.role NOT IN ('super_admin', 'teacher')
          )
        )
    )
  );

DROP POLICY IF EXISTS users_update_admin ON global.users;
CREATE POLICY users_update_admin ON global.users
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM global.current_profile() AS p
      WHERE p.status = 'ACTIVE'
        AND (
          p.role = 'super_admin'
          OR (
            p.role = 'teacher'
            AND p.class_id = users.class_id
            AND users.role NOT IN ('super_admin', 'teacher')
          )
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM global.current_profile() AS p
      WHERE p.status = 'ACTIVE'
        AND (
          p.role = 'super_admin'
          OR (
            p.role = 'teacher'
            AND p.class_id = users.class_id
            AND users.role NOT IN ('super_admin', 'teacher')
          )
        )
    )
  );

DROP POLICY IF EXISTS users_delete_admin ON global.users;
CREATE POLICY users_delete_admin ON global.users
  FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM global.current_profile() AS p
      WHERE p.status = 'ACTIVE'
        AND (
          p.role = 'super_admin'
          OR (
            p.role = 'teacher'
            AND p.class_id = users.class_id
            AND users.role NOT IN ('super_admin', 'teacher')
          )
        )
    )
  );

DROP POLICY IF EXISTS dashboard_links_select_scoped ON global.dashboard_links;
CREATE POLICY dashboard_links_select_scoped ON global.dashboard_links
  FOR SELECT TO authenticated
  USING (
    class_id IS NULL
    OR EXISTS (
      SELECT 1 FROM global.current_profile() AS p
      WHERE p.status = 'ACTIVE'
        AND (p.role = 'super_admin' OR p.class_id = dashboard_links.class_id)
    )
  );

DROP POLICY IF EXISTS dashboard_links_insert_admin ON global.dashboard_links;
CREATE POLICY dashboard_links_insert_admin ON global.dashboard_links
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM global.current_profile() AS p
      WHERE p.status = 'ACTIVE'
        AND (
          p.role = 'super_admin'
          OR (p.role = 'teacher' AND p.class_id = dashboard_links.class_id)
        )
    )
  );

DROP POLICY IF EXISTS dashboard_links_update_admin ON global.dashboard_links;
CREATE POLICY dashboard_links_update_admin ON global.dashboard_links
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM global.current_profile() AS p
      WHERE p.status = 'ACTIVE'
        AND (
          p.role = 'super_admin'
          OR (p.role = 'teacher' AND p.class_id = dashboard_links.class_id)
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM global.current_profile() AS p
      WHERE p.status = 'ACTIVE'
        AND (
          p.role = 'super_admin'
          OR (p.role = 'teacher' AND p.class_id = dashboard_links.class_id)
        )
    )
  );

DROP POLICY IF EXISTS dashboard_links_delete_admin ON global.dashboard_links;
CREATE POLICY dashboard_links_delete_admin ON global.dashboard_links
  FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM global.current_profile() AS p
      WHERE p.status = 'ACTIVE'
        AND (
          p.role = 'super_admin'
          OR (p.role = 'teacher' AND p.class_id = dashboard_links.class_id)
        )
    )
  );

DROP POLICY IF EXISTS seat_rounds_select_scoped ON global.seat_rounds;
CREATE POLICY seat_rounds_select_scoped ON global.seat_rounds
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM global.current_profile() AS p
      WHERE p.status = 'ACTIVE'
        AND (p.role = 'super_admin' OR p.class_id = seat_rounds.class_id)
    )
  );

DROP POLICY IF EXISTS seat_rounds_insert_admin ON global.seat_rounds;
CREATE POLICY seat_rounds_insert_admin ON global.seat_rounds
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM global.current_profile() AS p
      WHERE p.status = 'ACTIVE'
        AND (
          p.role = 'super_admin'
          OR (p.role = 'teacher' AND p.class_id = seat_rounds.class_id)
        )
    )
  );

DROP POLICY IF EXISTS seat_rounds_update_admin ON global.seat_rounds;
CREATE POLICY seat_rounds_update_admin ON global.seat_rounds
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM global.current_profile() AS p
      WHERE p.status = 'ACTIVE'
        AND (
          p.role = 'super_admin'
          OR (p.role = 'teacher' AND p.class_id = seat_rounds.class_id)
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM global.current_profile() AS p
      WHERE p.status = 'ACTIVE'
        AND (
          p.role = 'super_admin'
          OR (p.role = 'teacher' AND p.class_id = seat_rounds.class_id)
        )
    )
  );

DROP POLICY IF EXISTS seat_groups_select_scoped ON global.seat_groups;
CREATE POLICY seat_groups_select_scoped ON global.seat_groups
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM global.seat_rounds AS r
      JOIN global.current_profile() AS p ON p.status = 'ACTIVE'
      WHERE r.id = seat_groups.round_id
        AND (p.role = 'super_admin' OR p.class_id = r.class_id)
    )
  );

DROP POLICY IF EXISTS seat_groups_manage_scoped ON global.seat_groups;
CREATE POLICY seat_groups_manage_scoped ON global.seat_groups
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM global.seat_rounds AS r
      JOIN global.current_profile() AS p ON p.status = 'ACTIVE'
      WHERE r.id = seat_groups.round_id
        AND r.class_id IN (
          SELECT c.id FROM global.classes AS c WHERE c.status = 'ACTIVE'
        )
        AND (
          p.role = 'super_admin'
          OR (p.role IN ('teacher', 'class_admin') AND p.class_id = r.class_id)
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM global.seat_rounds AS r
      JOIN global.current_profile() AS p ON p.status = 'ACTIVE'
      WHERE r.id = seat_groups.round_id
        AND r.class_id IN (
          SELECT c.id FROM global.classes AS c WHERE c.status = 'ACTIVE'
        )
        AND (
          p.role = 'super_admin'
          OR (p.role IN ('teacher', 'class_admin') AND p.class_id = r.class_id)
        )
    )
  );

DROP POLICY IF EXISTS seat_allocations_select_scoped ON global.seat_allocations;
CREATE POLICY seat_allocations_select_scoped ON global.seat_allocations
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM global.seat_rounds AS r
      JOIN global.current_profile() AS p ON p.status = 'ACTIVE'
      WHERE r.id = seat_allocations.round_id
        AND (p.role = 'super_admin' OR p.class_id = r.class_id)
    )
  );

DROP POLICY IF EXISTS seat_bid_histories_select_scoped ON global.seat_bid_histories;
CREATE POLICY seat_bid_histories_select_scoped ON global.seat_bid_histories
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM global.seat_rounds AS r
      JOIN global.current_profile() AS p ON p.status = 'ACTIVE'
      WHERE r.id = seat_bid_histories.round_id
        AND (p.role = 'super_admin' OR p.class_id = r.class_id)
    )
  );

DROP POLICY IF EXISTS song_records_select_scoped ON global.song_records;
CREATE POLICY song_records_select_scoped ON global.song_records
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM global.current_profile() AS p
      WHERE p.status = 'ACTIVE'
        AND (p.role = 'super_admin' OR p.class_id = song_records.class_id)
    )
  );

DROP POLICY IF EXISTS song_records_insert_scoped ON global.song_records;
CREATE POLICY song_records_insert_scoped ON global.song_records
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM global.current_profile() AS p
      JOIN global.classes AS c ON c.id = song_records.class_id
      WHERE p.status = 'ACTIVE'
        AND c.status = 'ACTIVE'
        AND song_records.user_id = p.id
        AND (p.role = 'super_admin' OR p.class_id = song_records.class_id)
    )
  );

DROP POLICY IF EXISTS song_records_update_admin ON global.song_records;
CREATE POLICY song_records_update_admin ON global.song_records
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM global.current_profile() AS p
      WHERE p.status = 'ACTIVE'
        AND (
          p.role = 'super_admin'
          OR (p.role IN ('teacher', 'song_admin') AND p.class_id = song_records.class_id)
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM global.current_profile() AS p
      WHERE p.status = 'ACTIVE'
        AND (
          p.role = 'super_admin'
          OR (p.role IN ('teacher', 'song_admin') AND p.class_id = song_records.class_id)
        )
    )
  );

DROP POLICY IF EXISTS song_chats_select_scoped ON global.song_chats;
CREATE POLICY song_chats_select_scoped ON global.song_chats
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM global.song_records AS s
      JOIN global.current_profile() AS p ON p.status = 'ACTIVE'
      WHERE s.id = song_chats.song_record_id
        AND (p.role = 'super_admin' OR p.class_id = s.class_id)
    )
  );

DROP POLICY IF EXISTS song_chats_insert_scoped ON global.song_chats;
CREATE POLICY song_chats_insert_scoped ON global.song_chats
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM global.song_records AS s
      JOIN global.current_profile() AS p ON p.status = 'ACTIVE'
      JOIN global.classes AS c ON c.id = s.class_id AND c.status = 'ACTIVE'
      WHERE s.id = song_chats.song_record_id
        AND song_chats.user_id = p.id
        AND (p.role = 'super_admin' OR p.class_id = s.class_id)
    )
  );


DROP POLICY IF EXISTS seat_allocations_manage_admin ON global.seat_allocations;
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


CREATE OR REPLACE FUNCTION global.role_rank(p_role text)
RETURNS integer LANGUAGE sql IMMUTABLE STRICT SET search_path = '' AS $$
  SELECT CASE p_role WHEN 'super_admin' THEN 4 WHEN 'teacher' THEN 3
    WHEN 'class_admin' THEN 2 WHEN 'song_admin' THEN 2 WHEN 'user' THEN 1 ELSE 0 END;
$$;
CREATE OR REPLACE FUNCTION global.can_manage_user(p_class_id bigint, p_role text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM global.current_profile() p WHERE p.status = 'ACTIVE'
      AND global.role_rank(p.role) > global.role_rank(p_role)
      AND (p.role = 'super_admin' OR p.class_id = p_class_id)
  );
$$;
REVOKE ALL ON FUNCTION global.role_rank(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION global.can_manage_user(bigint, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION global.role_rank(text) TO authenticated;
GRANT EXECUTE ON FUNCTION global.can_manage_user(bigint, text) TO authenticated;

DROP POLICY IF EXISTS users_insert_admin ON global.users;
DROP POLICY IF EXISTS users_update_admin ON global.users;
DROP POLICY IF EXISTS users_delete_admin ON global.users;
CREATE POLICY users_insert_admin ON global.users FOR INSERT TO authenticated
  WITH CHECK (global.can_manage_user(class_id, role));
CREATE POLICY users_update_admin ON global.users FOR UPDATE TO authenticated
  USING (global.can_manage_user(class_id, role))
  WITH CHECK (global.can_manage_user(class_id, role));
CREATE POLICY users_delete_admin ON global.users FOR DELETE TO authenticated
  USING (global.can_manage_user(class_id, role));
DROP POLICY IF EXISTS users_select_managed ON global.users;
CREATE POLICY users_select_managed ON global.users FOR SELECT TO authenticated
  USING (global.can_manage_user(class_id, role));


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
        AND u.status = 'ACTIVE' AND u.role IN ('class_admin', 'song_admin', 'user')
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


-- New notices/links must belong to an explicitly selected class.
DROP POLICY IF EXISTS dashboard_links_insert_admin ON global.dashboard_links;
CREATE POLICY dashboard_links_insert_admin ON global.dashboard_links FOR INSERT TO authenticated
  WITH CHECK (class_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM global.current_profile() p WHERE p.status = 'ACTIVE'
      AND (p.role = 'super_admin' OR (p.role = 'teacher' AND p.class_id = dashboard_links.class_id))
  ));

NOTIFY pgrst, 'reload schema';
COMMIT;
