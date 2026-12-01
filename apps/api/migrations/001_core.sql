CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text NOT NULL UNIQUE,
  password_hash text NOT NULL, name text NOT NULL, verified_at timestamptz,
  suspended_at timestamptz, mfa_secret text, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE roles (name text PRIMARY KEY);
INSERT INTO roles VALUES ('tourist'), ('pokdarwis'), ('umkm'), ('guide'), ('admin');
CREATE TABLE user_roles (
  user_id uuid REFERENCES users ON DELETE CASCADE, role text REFERENCES roles,
  PRIMARY KEY (user_id, role)
);
CREATE TABLE sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  role text NOT NULL REFERENCES roles, access_hash text NOT NULL UNIQUE, refresh_hash text NOT NULL UNIQUE,
  access_until timestamptz NOT NULL, expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE account_tokens (
  hash text PRIMARY KEY, user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  purpose text NOT NULL CHECK (purpose IN ('verify','reset')), expires_at timestamptz NOT NULL
);
CREATE TABLE organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL,
  kind text NOT NULL REFERENCES roles CHECK (kind IN ('pokdarwis','umkm','guide')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','suspended'))
);
CREATE TABLE organization_members (
  organization_id uuid REFERENCES organizations ON DELETE CASCADE, user_id uuid REFERENCES users ON DELETE CASCADE,
  PRIMARY KEY (organization_id,user_id)
);
CREATE TABLE invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text NOT NULL, kind text NOT NULL REFERENCES roles
    CHECK (kind IN ('pokdarwis','umkm','guide')),
  hash text NOT NULL UNIQUE, expires_at timestamptz NOT NULL, consumed_at timestamptz,
  inviter uuid NOT NULL REFERENCES users
);
CREATE TABLE verification_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL UNIQUE REFERENCES organizations,
  applicant uuid NOT NULL REFERENCES users, description text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','submitted','under_review','returned','approved','rejected','suspended')),
  reviewer uuid REFERENCES users, reason text, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE verification_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), request_id uuid NOT NULL REFERENCES verification_requests,
  object_key text NOT NULL UNIQUE, mime text NOT NULL, size_bytes integer NOT NULL CHECK (size_bytes BETWEEN 1 AND 10485760)
);
CREATE TABLE regions (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), parent_id uuid REFERENCES regions, name text NOT NULL,
  UNIQUE NULLS NOT DISTINCT (parent_id,name), CHECK (id <> parent_id));
CREATE TABLE categories (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL UNIQUE);
CREATE TABLE facilities (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL UNIQUE);
CREATE TABLE destinations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES organizations,
  published_version_id uuid, archived_at timestamptz, coordinates geography(Point,4326),
  operational_status text NOT NULL DEFAULT 'open' CHECK (operational_status IN ('open','closed','maintenance')),
  operational_reason text, expected_open_at timestamptz,
  operational_revision integer NOT NULL DEFAULT 0, status_updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (operational_status = 'open' OR nullif(btrim(operational_reason),'') IS NOT NULL)
);
CREATE INDEX destinations_geo ON destinations USING gist(coordinates);
CREATE INDEX destinations_org ON destinations(organization_id);
CREATE TABLE content_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), destination_id uuid NOT NULL REFERENCES destinations,
  version integer NOT NULL CHECK (version > 0), author uuid NOT NULL REFERENCES users,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','pending_review','published','returned','rejected')),
  reviewer uuid REFERENCES users, reason text, updated_at timestamptz NOT NULL DEFAULT now(),
  name text NOT NULL, slug text NOT NULL, description text NOT NULL, address text NOT NULL,
  region_id uuid NOT NULL REFERENCES regions, category_id uuid NOT NULL REFERENCES categories,
  price integer CHECK (price >= 0), longitude double precision CHECK (longitude BETWEEN -180 AND 180),
  latitude double precision CHECK (latitude BETWEEN -90 AND 90), maps_url text,
  phone text, whatsapp text, demo boolean NOT NULL DEFAULT false,
  UNIQUE(destination_id,version), UNIQUE(destination_id,id), CHECK ((latitude IS NULL) = (longitude IS NULL))
);
ALTER TABLE destinations ADD FOREIGN KEY (id,published_version_id) REFERENCES content_versions(destination_id,id);
CREATE INDEX content_name_trgm ON content_versions USING gin(name gin_trgm_ops);
CREATE UNIQUE INDEX content_in_progress ON content_versions(destination_id) WHERE status IN ('draft','pending_review');
CREATE TABLE destination_facilities (
  version_id uuid REFERENCES content_versions ON DELETE CASCADE, facility_id uuid REFERENCES facilities,
  PRIMARY KEY(version_id, facility_id)
);
CREATE TABLE opening_hours (
  version_id uuid REFERENCES content_versions ON DELETE CASCADE, day smallint CHECK (day BETWEEN 1 AND 7),
  opens time NOT NULL, closes time NOT NULL CHECK (closes > opens), PRIMARY KEY(version_id, day)
);
CREATE TABLE destination_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), version_id uuid NOT NULL REFERENCES content_versions,
  state text NOT NULL DEFAULT 'processing' CHECK (state IN ('processing','failed','pending_review','approved','rejected')),
  source_key text NOT NULL, object_key text, thumbnail_key text, captions_key text,
  mime text NOT NULL, alt text NOT NULL, cover boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(), failure text, lease_until timestamptz
);
CREATE UNIQUE INDEX destination_one_cover ON destination_media(version_id) WHERE cover;
CREATE TABLE operation_status_history (
  destination_id uuid REFERENCES destinations, revision integer NOT NULL, author uuid NOT NULL REFERENCES users,
  status text NOT NULL, reason text, expected_open_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(destination_id, revision)
);
CREATE TABLE notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES users,
  message text NOT NULL, read_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid REFERENCES users,
  destination_id uuid REFERENCES destinations, message text NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved','dismissed')),
  resolution text, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE faq (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), question text NOT NULL, answer text NOT NULL, visible boolean NOT NULL DEFAULT true);
CREATE TABLE banners (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), title text NOT NULL, body text NOT NULL, visible boolean NOT NULL DEFAULT true);
CREATE TABLE audit_logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, actor uuid REFERENCES users,
  action text NOT NULL, resource_id uuid NOT NULL, detail jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now()
);
CREATE FUNCTION audit_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Audit logs are append-only'; END;
$$;
CREATE TRIGGER audit_immutable BEFORE UPDATE OR DELETE ON audit_logs FOR EACH ROW EXECUTE FUNCTION audit_immutable();
CREATE TABLE analytics_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, destination_id uuid NOT NULL REFERENCES destinations,
  kind text NOT NULL CHECK (kind IN ('view','phone','whatsapp')), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX analytics_dest ON analytics_events(destination_id,kind);
