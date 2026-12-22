-- Run after the preceding numbered SQL file.
BEGIN;

CREATE SCHEMA IF NOT EXISTS global;

REVOKE ALL ON SCHEMA global FROM PUBLIC;
GRANT USAGE ON SCHEMA global TO authenticated, service_role;

CREATE TABLE global.classes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  generation integer NOT NULL CHECK (generation > 0),
  class_number integer NOT NULL CHECK (class_number > 0),
  code varchar UNIQUE,
  description text,
  status varchar NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('ACTIVE', 'ARCHIVED')),
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_classes_generation_number UNIQUE (generation, class_number)
);

CREATE TABLE global.users (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  class_id bigint REFERENCES global.classes(id),
  username varchar NOT NULL UNIQUE,
  role varchar NOT NULL DEFAULT 'user'
    CHECK (role IN ('super_admin', 'song_admin', 'teacher', 'class_admin', 'user')),
  member_type text NOT NULL DEFAULT 'STUDENT'
    CHECK (member_type IN ('STUDENT', 'TEACHER')),
  mattermost_username text,
  status varchar NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('ACTIVE', 'INACTIVE')),
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  auth_user_id uuid UNIQUE REFERENCES auth.users(id),
  email text,
  CONSTRAINT users_class_role_consistency CHECK (
    (role = 'super_admin' AND class_id IS NULL)
    OR (role <> 'super_admin' AND class_id IS NOT NULL)
  ),
  CONSTRAINT users_role_member_type_consistency CHECK (
    (role IN ('super_admin', 'teacher') AND member_type = 'TEACHER')
    OR (role IN ('song_admin', 'class_admin', 'user') AND member_type = 'STUDENT')
  ),
  CONSTRAINT uq_users_id_class UNIQUE (id, class_id)
);

CREATE UNIQUE INDEX uq_users_active_teacher_per_class
  ON global.users (class_id)
  WHERE role = 'teacher' AND status = 'ACTIVE';

CREATE TABLE global.dashboard_links (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  class_id bigint REFERENCES global.classes(id),
  title varchar NOT NULL,
  url text NOT NULL,
  description text,
  display_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE global.seat_rounds (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  class_id bigint NOT NULL REFERENCES global.classes(id),
  round integer NOT NULL CHECK (round > 0),
  title varchar NOT NULL,
  people_per_group integer NOT NULL CHECK (people_per_group IN (2, 3)),
  is_closed boolean NOT NULL DEFAULT false,
  is_gamble_enabled boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_seat_rounds_class_round UNIQUE (class_id, round),
  CONSTRAINT uq_seat_rounds_id_class UNIQUE (id, class_id)
);

CREATE TABLE global.seat_groups (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  round_id bigint NOT NULL REFERENCES global.seat_rounds(id),
  group_name varchar NOT NULL,
  member_1_id bigint NOT NULL REFERENCES global.users(id),
  member_2_id bigint REFERENCES global.users(id),
  member_3_id bigint REFERENCES global.users(id),
  gamble_locked boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_seat_groups_round_name UNIQUE (round_id, group_name),
  CONSTRAINT uq_seat_groups_id_round UNIQUE (id, round_id),
  CONSTRAINT ck_seat_groups_distinct_members CHECK (
    member_1_id IS DISTINCT FROM member_2_id
    AND member_1_id IS DISTINCT FROM member_3_id
    AND member_2_id IS DISTINCT FROM member_3_id
  )
);

CREATE TABLE global.seat_allocations (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  round_id bigint NOT NULL REFERENCES global.seat_rounds(id),
  seat_code varchar NOT NULL,
  bid_price integer NOT NULL DEFAULT 0 CHECK (bid_price >= 0),
  is_locked boolean NOT NULL DEFAULT false,
  group_id bigint,
  member_left_id bigint REFERENCES global.users(id),
  member_middle_id bigint REFERENCES global.users(id),
  member_right_id bigint REFERENCES global.users(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_seat_allocations_round_seat UNIQUE (round_id, seat_code),
  CONSTRAINT fk_seat_allocations_group_round
    FOREIGN KEY (group_id, round_id)
    REFERENCES global.seat_groups(id, round_id),
  CONSTRAINT ck_seat_allocations_distinct_members CHECK (
    member_left_id IS NULL OR member_middle_id IS NULL OR member_left_id <> member_middle_id
  ),
  CONSTRAINT ck_seat_allocations_distinct_right_members CHECK (
    (member_left_id IS NULL OR member_right_id IS NULL OR member_left_id <> member_right_id)
    AND (member_middle_id IS NULL OR member_right_id IS NULL OR member_middle_id <> member_right_id)
  )
);

CREATE TABLE global.seat_bid_histories (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  round_id bigint NOT NULL REFERENCES global.seat_rounds(id),
  seat_code varchar NOT NULL,
  user_id bigint NOT NULL REFERENCES global.users(id),
  prev_group_name varchar,
  next_group_name varchar,
  price_change integer NOT NULL DEFAULT 0,
  bid_price integer NOT NULL CHECK (bid_price >= 0),
  method varchar NOT NULL DEFAULT 'NORMAL',
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE global.song_records (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  class_id bigint NOT NULL REFERENCES global.classes(id),
  user_id bigint NOT NULL,
  reason text,
  song_name varchar,
  youtube_url text,
  status varchar NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'singing', 'completed', 'canceled')),
  display_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz DEFAULT now(),
  CONSTRAINT fk_song_records_user_class
    FOREIGN KEY (user_id, class_id)
    REFERENCES global.users(id, class_id),
  CONSTRAINT uq_song_records_id_class UNIQUE (id, class_id)
);

CREATE TABLE global.song_chats (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  song_record_id bigint NOT NULL REFERENCES global.song_records(id),
  user_id bigint NOT NULL REFERENCES global.users(id),
  nickname varchar NOT NULL,
  message text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_users_class_id ON global.users(class_id);
CREATE INDEX idx_users_mattermost_username ON global.users(mattermost_username);
CREATE INDEX idx_dashboard_links_class_id ON global.dashboard_links(class_id);
CREATE INDEX idx_seat_rounds_class_id ON global.seat_rounds(class_id);
CREATE INDEX idx_seat_groups_round_id ON global.seat_groups(round_id);
CREATE INDEX idx_seat_allocations_round_id ON global.seat_allocations(round_id);
CREATE INDEX idx_seat_bid_histories_round_id ON global.seat_bid_histories(round_id);
CREATE INDEX idx_song_records_class_id ON global.song_records(class_id);
CREATE INDEX idx_song_chats_song_record_id ON global.song_chats(song_record_id);

CREATE FUNCTION global.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE FUNCTION global.validate_seat_group()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  group_class_id bigint;
  group_size integer;
  member_id bigint;
BEGIN
  SELECT r.class_id, r.people_per_group
  INTO group_class_id, group_size
  FROM global.seat_rounds AS r
  WHERE r.id = NEW.round_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Seat round does not exist'
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  IF group_size = 2 AND (NEW.member_2_id IS NULL OR NEW.member_3_id IS NOT NULL) THEN
    RAISE EXCEPTION 'A two-person group must have exactly two members'
      USING ERRCODE = 'check_violation';
  END IF;
  IF group_size = 3 AND (NEW.member_2_id IS NULL OR NEW.member_3_id IS NULL) THEN
    RAISE EXCEPTION 'A three-person group must have exactly three members'
      USING ERRCODE = 'check_violation';
  END IF;

  FOREACH member_id IN ARRAY ARRAY[
    NEW.member_1_id,
    NEW.member_2_id,
    NEW.member_3_id
  ] LOOP
    IF member_id IS NOT NULL AND NOT EXISTS (
      SELECT 1
      FROM global.users AS u
      WHERE u.id = member_id
        AND u.class_id = group_class_id
    ) THEN
      RAISE EXCEPTION 'Seat group members must belong to the round class'
        USING ERRCODE = 'check_violation';
    END IF;
  END LOOP;

  RETURN NEW;
END;
$$;

CREATE FUNCTION global.validate_seat_allocation_members()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  round_class_id bigint;
  member_id bigint;
BEGIN
  SELECT r.class_id INTO round_class_id
  FROM global.seat_rounds AS r
  WHERE r.id = NEW.round_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Seat round does not exist'
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  FOREACH member_id IN ARRAY ARRAY[
    NEW.member_left_id,
    NEW.member_middle_id,
    NEW.member_right_id
  ] LOOP
    IF member_id IS NOT NULL AND NOT EXISTS (
      SELECT 1
      FROM global.users AS u
      WHERE u.id = member_id
        AND u.class_id = round_class_id
    ) THEN
      RAISE EXCEPTION 'Seat allocation members must belong to the round class'
        USING ERRCODE = 'check_violation';
    END IF;
  END LOOP;

  RETURN NEW;
END;
$$;

CREATE TRIGGER seat_groups_validate_members
  BEFORE INSERT OR UPDATE ON global.seat_groups
  FOR EACH ROW EXECUTE FUNCTION global.validate_seat_group();

CREATE TRIGGER seat_allocations_validate_members
  BEFORE INSERT OR UPDATE ON global.seat_allocations
  FOR EACH ROW EXECUTE FUNCTION global.validate_seat_allocation_members();

CREATE TRIGGER classes_set_updated_at
  BEFORE UPDATE ON global.classes
  FOR EACH ROW EXECUTE FUNCTION global.set_updated_at();

CREATE FUNCTION global.prevent_last_super_admin_removal()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  removes_active_admin boolean := false;
  remaining_admins bigint;
BEGIN
  IF TG_OP = 'DELETE' THEN
    removes_active_admin := OLD.role = 'super_admin' AND OLD.status = 'ACTIVE';
  ELSIF OLD.role = 'super_admin' AND OLD.status = 'ACTIVE' THEN
    removes_active_admin :=
      NEW.role <> 'super_admin'
      OR NEW.status <> 'ACTIVE'
      OR NEW.class_id IS NOT NULL;
  END IF;

  IF removes_active_admin THEN
    PERFORM pg_advisory_xact_lock(71234001, 1);
    SELECT count(*) INTO remaining_admins
    FROM global.users
    WHERE role = 'super_admin'
      AND status = 'ACTIVE'
      AND id <> OLD.id;

    IF remaining_admins < 1 THEN
      RAISE EXCEPTION 'At least one active super_admin must remain'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER users_prevent_last_super_admin_removal
  BEFORE UPDATE OR DELETE ON global.users
  FOR EACH ROW EXECUTE FUNCTION global.prevent_last_super_admin_removal();

CREATE FUNCTION global.current_profile()
RETURNS TABLE (
  id bigint,
  class_id bigint,
  username text,
  role text,
  member_type text,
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
    u.member_type,
    u.mattermost_username,
    u.status::text
  FROM global.users AS u
  WHERE u.auth_user_id = auth.uid()
  LIMIT 1
$$;

REVOKE ALL ON FUNCTION global.current_profile() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION global.current_profile() TO authenticated;

CREATE TRIGGER users_set_updated_at
  BEFORE UPDATE ON global.users
  FOR EACH ROW EXECUTE FUNCTION global.set_updated_at();

CREATE TRIGGER song_records_set_updated_at
  BEFORE UPDATE ON global.song_records
  FOR EACH ROW EXECUTE FUNCTION global.set_updated_at();

ALTER TABLE global.classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE global.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE global.dashboard_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE global.seat_rounds ENABLE ROW LEVEL SECURITY;
ALTER TABLE global.seat_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE global.seat_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE global.seat_bid_histories ENABLE ROW LEVEL SECURITY;
ALTER TABLE global.song_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE global.song_chats ENABLE ROW LEVEL SECURITY;

CREATE POLICY classes_select_scoped ON global.classes
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM global.current_profile() AS p
      WHERE p.status = 'ACTIVE'
        AND (p.role = 'super_admin' OR p.class_id = classes.id)
    )
  );

CREATE POLICY classes_insert_super_admin ON global.classes
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM global.current_profile() AS p
      WHERE p.status = 'ACTIVE' AND p.role = 'super_admin'
    )
  );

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

CREATE POLICY seat_rounds_select_scoped ON global.seat_rounds
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM global.current_profile() AS p
      WHERE p.status = 'ACTIVE'
        AND (p.role = 'super_admin' OR p.class_id = seat_rounds.class_id)
    )
  );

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

CREATE POLICY song_records_select_scoped ON global.song_records
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM global.current_profile() AS p
      WHERE p.status = 'ACTIVE'
        AND (p.role = 'super_admin' OR p.class_id = song_records.class_id)
    )
  );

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

GRANT SELECT ON ALL TABLES IN SCHEMA global TO authenticated;
REVOKE SELECT ON global.users FROM authenticated;
GRANT SELECT (
  id, class_id, username, role, member_type, mattermost_username, status, created_at
) ON global.users TO authenticated;

GRANT INSERT, UPDATE ON global.classes TO authenticated;
GRANT INSERT, UPDATE, DELETE ON global.dashboard_links TO authenticated;
GRANT INSERT, UPDATE ON global.seat_rounds TO authenticated;
GRANT INSERT, UPDATE, DELETE ON global.seat_groups TO authenticated;
GRANT INSERT ON global.song_records TO authenticated;
GRANT UPDATE ON global.song_records TO authenticated;
GRANT INSERT ON global.song_chats TO authenticated;
GRANT INSERT (
  class_id, username, role, member_type, mattermost_username, status
) ON global.users TO authenticated;
GRANT UPDATE (
  class_id, username, role, member_type, mattermost_username, status
) ON global.users TO authenticated;
GRANT DELETE ON global.users TO authenticated;

GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA global TO service_role;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA global TO authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA global
  GRANT ALL PRIVILEGES ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA global
  GRANT USAGE, SELECT ON SEQUENCES TO authenticated, service_role;

COMMIT;
