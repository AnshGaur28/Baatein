#!/usr/bin/env bash
# Backs up made-up data from a temporary MongoDB to a stand-in for the bucket and
# restores it. Needs Docker, mongodump, mongorestore, age, jq and the AWS CLI.
set -euo pipefail
cd "$(dirname "$0")"

work=$(mktemp -d)
mongo=$(docker run --detach --rm --publish 127.0.0.1::27017 \
  --env MONGO_INITDB_ROOT_USERNAME=root --env MONGO_INITDB_ROOT_PASSWORD=root mongo:8.0)
s3=$(docker run --detach --rm --publish 127.0.0.1::9090 adobe/s3mock:5.2.3)
trap 'docker stop "$mongo" "$s3" > /dev/null; rm -rf "$work"' EXIT

mongo_address=$(docker port "$mongo" 27017)
s3_address=$(docker port "$s3" 9090)
shell() { docker exec "$mongo" mongosh --quiet mongodb://root:root@127.0.0.1/admin --eval "$1"; }

export AWS_ENDPOINT_URL="http://$s3_address" AWS_REGION=test
export AWS_ACCESS_KEY_ID=test AWS_SECRET_ACCESS_KEY=test
export AWS_REQUEST_CHECKSUM_CALCULATION=when_required AWS_RESPONSE_CHECKSUM_VALIDATION=when_required
export BUCKET=backups
for _ in {1..60}; do
  if shell 'db.hello().ok' &> /dev/null && aws s3api list-buckets &> /dev/null; then break; fi
  sleep 1
done
aws s3api create-bucket --bucket "$BUCKET" > /dev/null

# The user has the rights that README.md recommends, and a password that needs escaping.
# shellcheck disable=SC2016
shell '
  const shop = db.getSiblingDB("shop");
  shop.users.insertMany([...Array(500).keys()].map((n) => ({ name: `Zoë ${n} 🙂`, email: `${n}@example.com`, createdAt: new Date(n) })));
  shop.users.createIndex({ email: 1 }, { unique: true });
  shop.sessions.createIndex({ createdAt: 1 }, { expireAfterSeconds: 3600 });
  shop.orders.insertOne({ price: Decimal128("19.90"), count: Long("9007199254740993"), file: BinData(0, "AAEC") });
  db.getSiblingDB("empty").createCollection("users");
  db.createUser({ user: "backup", pwd: "p@ss/word", roles: [{ role: "read", db: "shop" }, { role: "read", db: "empty" }] });
' > /dev/null
export MONGO_URI="mongodb://backup:p%40ss%2Fword@$mongo_address/?authSource=admin"

age-keygen --output "$work/key" 2> /dev/null
AGE_PUBLIC_KEY=$(age-keygen -y "$work/key")
export AGE_PUBLIC_KEY

echo 'A backup can be restored'
./backup.sh shop
key=$(aws s3api list-objects-v2 --bucket "$BUCKET" --query 'Contents[0].Key' --output text)
aws s3api get-object --bucket "$BUCKET" --key "$key" "$work/backup.age" > /dev/null
[[ $(head -1 "$work/backup.age") == age-encryption.org/v1 ]]
age --decrypt --identity "$work/key" --output "$work/backup" "$work/backup.age"
mongorestore --quiet --uri="mongodb://root:root@$mongo_address" --gzip --archive="$work/backup" \
  --nsFrom='shop.*' --nsTo='shop_restored.*'
shell '
  const read = (name) => {
    const one = db.getSiblingDB(name);
    const collections = one.getCollectionNames().sort();
    return EJSON.stringify(collections.map((c) => [c, one[c].find().sort({ _id: 1 }).toArray(), one[c].getIndexes()]), { relaxed: false });
  };
  assert.equal(read("shop_restored"), read("shop"));
  assert.equal(db.getSiblingDB("shop_restored").users.countDocuments(), 500);
' > /dev/null

# Runs a backup that must fail with this message, and must not show the address.
fails() {
  local message=$1 output
  shift
  echo "Fails: $message"
  if output=$(env "$@" 2>&1); then echo 'It did not fail'; exit 1; fi
  if [[ $output != *"$message"* || $output == *"$mongo_address"* || $output == *p%40ss* ]]; then echo "$output"; exit 1; fi
}
fails 'The dump is empty' ./backup.sh empty
fails 'may not read this database' ./backup.sh unknown
fails 'refused the user or the password' MONGO_URI="${MONGO_URI/word/wrong}" ./backup.sh shop
fails 'could not be reached' MONGO_URI='mongodb://127.0.0.1:1/?serverSelectionTimeoutMS=1000' ./backup.sh shop
fails 'Check the public key' AGE_PUBLIC_KEY=wrong ./backup.sh shop
fails 'The upload failed' BUCKET=missing ./backup.sh shop

[[ $(aws s3api list-objects-v2 --bucket "$BUCKET" --query 'length(Contents)') == 1 ]]
echo 'All good'
