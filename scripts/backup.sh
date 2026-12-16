#!/usr/bin/env bash
# Dumps one database, encrypts it and uploads it, see "Backups" in README.md.
# Logs of a public repository are public, so errors of mongodump are not shown:
# they can contain the address of the database.
set -euo pipefail
umask 077

database=$1
: "${MONGO_URI:?is empty}" "${AGE_PUBLIC_KEY:?is empty}" "${BUCKET:?is empty}"

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
file="$work/backup"
log="$work/log"

fail() {
  echo "::error title=No backup of $database::$1"
  exit 1
}

# Only the encrypted dump touches the disk, and the address is not an argument,
# because other processes can read those.
mongodump --config=<(jq --null-input '{ uri: env.MONGO_URI }') --db="$database" --archive --gzip 2> "$log" |
  age --encrypt --recipient "$AGE_PUBLIC_KEY" > "$file" 2> "$work/age-log" || {
  [[ ! -s "$work/age-log" ]] || fail 'The dump could not be encrypted. Check the public key.'
  case $(< "$log") in
    *[Aa]uthentication*failed* | *'auth error'*) fail 'The database refused the user or the password.' ;;
    *'not authorized'* | *'not allowed'*) fail 'The database user may not read this database.' ;;
    *'server selection'* | *'no such host'* | *lookup*) fail 'The database could not be reached.' ;;
    *) fail 'mongodump failed. Run it on your own computer to see why.' ;;
  esac
}

# mongodump is also happy with a database that is empty or does not exist.
grep --quiet --extended-regexp 'done dumping .*\([1-9][0-9]* documents?\)' "$log" || fail 'The dump is empty.'

# The bucket compares the checksum and refuses a file that arrived damaged.
name="$database/$(date -u +%Y-%m-%dT%H%M%SZ).archive.gz.age"
aws s3api put-object --bucket "$BUCKET" --key "$name" --body "$file" \
  --content-md5 "$(openssl md5 -binary "$file" | base64)" > /dev/null || fail 'The upload failed.'

echo "Uploaded $name"
