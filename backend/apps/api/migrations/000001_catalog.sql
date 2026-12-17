-- +goose Up
CREATE SCHEMA swan;
REVOKE ALL ON SCHEMA swan FROM PUBLIC;

-- One current revision per stable ID. New resources start unpublished.
CREATE TABLE swan.resources (
    id text COLLATE "C" PRIMARY KEY CHECK (id ~ '^[a-z0-9][a-z0-9_-]{0,127}$'),
    title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 256 AND btrim(title) <> ''),
    revision bigint NOT NULL CHECK (revision BETWEEN 1 AND 9007199254740991),
    source_tsx text COLLATE "C" NOT NULL CHECK (octet_length(source_tsx) BETWEEN 1 AND 262144),
    is_public boolean NOT NULL DEFAULT false,
    allow_preview boolean NOT NULL DEFAULT false,
    approved_revision bigint CHECK (approved_revision BETWEEN 1 AND revision)
);
REVOKE ALL ON swan.resources FROM PUBLIC;

-- A published revision must always refer to the same source bytes, including
-- while hidden. Old approval does not carry over when the revision advances.
-- +goose StatementBegin
CREATE FUNCTION swan.check_resource_update() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
    -- Retire by unpublishing. A deleted ID must never be recycled while an
    -- older result with the same revision could still be in flight.
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'retire resources by unpublishing' USING ERRCODE = '23514';
    END IF;
    IF NEW.id <> OLD.id OR NEW.revision < OLD.revision OR
       ((NEW.source_tsx <> OLD.source_tsx OR NEW.title IS DISTINCT FROM OLD.title)
        AND NEW.revision = OLD.revision) THEN
        RAISE EXCEPTION 'resource identity or revision conflict' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;
-- +goose StatementEnd
REVOKE ALL ON FUNCTION swan.check_resource_update() FROM PUBLIC;
CREATE TRIGGER check_resource_update BEFORE UPDATE OR DELETE ON swan.resources
    FOR EACH ROW EXECUTE FUNCTION swan.check_resource_update();

CREATE INDEX resources_published_id_idx ON swan.resources (id) INCLUDE (title, revision)
    WHERE is_public AND allow_preview AND approved_revision = revision;

-- Grant the reader USAGE on the schema and SELECT on this view only.
CREATE VIEW swan.published_resources WITH (security_barrier = true) AS
    SELECT id, title, revision, source_tsx
    FROM swan.resources
    WHERE is_public AND allow_preview AND approved_revision = revision;
REVOKE ALL ON swan.published_resources FROM PUBLIC;

-- +goose Down
DROP VIEW swan.published_resources;
DROP TABLE swan.resources;
DROP FUNCTION swan.check_resource_update();
DROP SCHEMA swan;
