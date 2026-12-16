#!/usr/bin/env bash
# For Ubuntu 24.04 on GitHub. The database tools support MongoDB 4.2 to 9.0. The
# age of Ubuntu is too old for the keys that age-keygen makes today.
set -euo pipefail

cd "$(mktemp -d)"
get() {
  curl --fail --silent --show-error --location --retry 3 --output "$1" "$2"
  echo "$3  $1" | sha256sum --check --quiet
}
get tools.tgz https://fastdl.mongodb.org/tools/db/mongodb-database-tools-ubuntu2404-x86_64-100.20.1.tgz \
  20f43dcaa37f5a4841ac5a91da685a488a5ebbd81113c018e25a6b544cc350ea
get age.tgz https://github.com/FiloSottile/age/releases/download/v1.4.0/age-v1.4.0-linux-amd64.tar.gz \
  63d2f666efd5456eff86c956449ecb322f2b6eb6c5a5af4714ebb318650867cd

tar --extract --file tools.tgz --strip-components 2 --wildcards '*/bin/mongodump' '*/bin/mongorestore'
tar --extract --file age.tgz --strip-components 1 age/age age/age-keygen
sudo install mongodump mongorestore age age-keygen /usr/local/bin
