ALTER TABLE content_versions DROP CONSTRAINT content_versions_status_check;
ALTER TABLE content_versions ADD CHECK (status IN ('draft','pending_review','published','returned','rejected','discarded'));
ALTER TABLE content_versions ADD COLUMN edit_revision integer NOT NULL DEFAULT 0 CHECK (edit_revision >= 0);
CREATE INDEX media_processing ON destination_media(created_at,id) WHERE state='processing';
CREATE INDEX regions_parent ON regions(parent_id);
CREATE INDEX reports_queue ON reports(status,created_at DESC);
