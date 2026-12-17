-- name: ResourceSource :one
SELECT id, title, revision, source_tsx
FROM swan.published_resources
WHERE id = $1;
