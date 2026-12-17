-- name: PublishGallery :execrows
INSERT INTO swan.gallery_release AS current_release (generation, revision, digest, payload)
VALUES ($1, $2, $3, $4)
ON CONFLICT (singleton) DO UPDATE
SET generation = $1, revision = $2, digest = $3, payload = $4
WHERE $1 > current_release.generation
  AND $2 >= current_release.revision;
