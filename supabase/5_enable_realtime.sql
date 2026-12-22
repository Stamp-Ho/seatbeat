BEGIN;

DO $$
DECLARE table_name text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    CREATE PUBLICATION supabase_realtime;
  END IF;
  FOREACH table_name IN ARRAY ARRAY[
    'seat_allocations', 'seat_bid_histories', 'song_records', 'song_chats'
  ] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables p WHERE p.pubname = 'supabase_realtime'
        AND p.schemaname = 'global' AND p.tablename = table_name
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE global.%I', table_name);
    END IF;
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;
