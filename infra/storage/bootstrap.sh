set -eu
umask 077
mcli alias set local http://storage:9000 "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD" >/dev/null
mcli mb --ignore-existing local/skillsetu-v2-evidence >/dev/null
mcli anonymous set none local/skillsetu-v2-evidence >/dev/null
mcli admin policy create local skillsetu-evidence /policy.json >/dev/null
mcli admin user add local skillsetu-evidence "$EVIDENCE_STORE_PASSWORD" >/dev/null
mcli admin policy attach local skillsetu-evidence --user skillsetu-evidence >/dev/null
echo 'Private evidence bucket provisioned.'
