#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
node --test
npm run proof:check
npm run docs:check
node examples/two-agents.mjs
archive=$(npm pack --silent --offline --ignore-scripts --pack-destination "$scratch")
npm install --prefix "$scratch/client" --ignore-scripts --offline --no-audit --no-fund "$scratch/$archive"
node checks/docs-index.mjs "$scratch/client/node_modules/@bradfer/basket-agent"
export EXPECTED_VERSION=$(node -p 'require("./package.json").version')
node checks/public-install.mjs "$scratch/client/node_modules/.bin/basket-agent"
cp checks/stock.mjs "$scratch/client/"
node "$scratch/client/stock.mjs"
cp checks/household.mjs "$scratch/client/"
node "$scratch/client/household.mjs"
cp checks/receipt.mjs "$scratch/client/"
node "$scratch/client/receipt.mjs"
cp checks/capture.mjs "$scratch/client/"
node "$scratch/client/capture.mjs"
cp checks/supply.mjs "$scratch/client/"
node "$scratch/client/supply.mjs"

cp checks/identity.mjs "$scratch/client/"
node "$scratch/client/identity.mjs"
cp checks/modules.mjs "$scratch/client/"
(cd "$scratch/client" && node modules.mjs)
