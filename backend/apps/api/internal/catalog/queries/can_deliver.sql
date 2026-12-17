-- name: CanDeliver :one
SELECT EXISTS (
    SELECT 1
    FROM swan.published_resources
    WHERE id = $1 AND revision = $2
) AS allowed;
