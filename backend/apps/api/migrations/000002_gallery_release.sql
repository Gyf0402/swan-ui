-- +goose Up
-- One public read model, unrelated to the private edition or checkout data.
-- Keep the JSON text byte-for-byte so Go and the publisher hash the same input.
CREATE TABLE swan.gallery_release (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    generation bigint NOT NULL CHECK (generation BETWEEN 1 AND 9007199254740991),
    revision bigint NOT NULL CHECK (revision BETWEEN 0 AND 9007199254740991),
    digest bytea NOT NULL CHECK (octet_length(digest) = 32),
    payload text NOT NULL CHECK (octet_length(payload) BETWEEN 2 AND 2097152),
    CHECK (sha256(convert_to(payload, 'UTF8')) = digest),
    CHECK (payload IS JSON OBJECT WITH UNIQUE KEYS),
    CHECK (payload::jsonb ?& ARRAY['revision','hidden','picks','rank','works']),
    CHECK ((payload::jsonb - ARRAY['revision','hidden','picks','rank','works']) = '{}'::jsonb),
    CHECK (payload::jsonb -> 'revision' = to_jsonb(revision)),
    CHECK (jsonb_typeof(payload::jsonb -> 'hidden') = 'array'),
    CHECK (jsonb_typeof(payload::jsonb -> 'picks') = 'array'),
    CHECK (jsonb_typeof(payload::jsonb -> 'rank') = 'array'),
    CHECK (jsonb_typeof(payload::jsonb -> 'works') = 'array')
);
REVOKE ALL ON swan.gallery_release FROM PUBLIC;

CREATE VIEW swan.published_gallery WITH (security_barrier = true) AS
    SELECT generation,revision,digest,payload FROM swan.gallery_release
    WHERE singleton;
REVOKE ALL ON swan.published_gallery FROM PUBLIC;

-- +goose Down
DROP VIEW swan.published_gallery;
DROP TABLE swan.gallery_release;
