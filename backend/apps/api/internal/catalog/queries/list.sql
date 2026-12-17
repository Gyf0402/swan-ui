-- name: ListResources :many
SELECT id, title, revision
FROM swan.published_resources
ORDER BY id ASC
LIMIT $1 OFFSET $2;
