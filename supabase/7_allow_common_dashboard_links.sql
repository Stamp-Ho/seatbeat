BEGIN;

-- Common links (NULL class_id) are managed only by super_admin.
DROP POLICY IF EXISTS dashboard_links_insert_admin ON global.dashboard_links;
CREATE POLICY dashboard_links_insert_admin ON global.dashboard_links
  FOR INSERT TO authenticated
  WITH CHECK (EXISTS (
    SELECT 1 FROM global.current_profile() p
    WHERE p.status = 'ACTIVE'
      AND (p.role = 'super_admin'
        OR (p.role = 'teacher' AND dashboard_links.class_id = p.class_id))
  ));

NOTIFY pgrst, 'reload schema';
COMMIT;
