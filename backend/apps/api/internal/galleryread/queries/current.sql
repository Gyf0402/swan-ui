-- name: CurrentGallery :one
SELECT payload
FROM swan.published_gallery
WHERE generation = $1 AND revision = $2 AND digest = decode($3, 'hex')
  AND octet_length(payload) BETWEEN 1 AND 2097152;
