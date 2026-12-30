#!/usr/bin/env bash
# The install command of vercel.json. The page links Bobine from ../millotdotapp, which is private: MILLOTDOTAPP_TOKEN,
# in the Vercel project's environment variables, is a GitHub token that can only read that repository.
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ ! -d ../millotdotapp/bobine ]]; then
  : "${MILLOTDOTAPP_TOKEN:?is not set in the Vercel project}"
  # Through a helper, so that the token is in no log and no .git/config.
  # shellcheck disable=SC2016
  git -c credential.helper= \
    -c credential.helper='!f() { echo username=x-access-token; echo "password=$MILLOTDOTAPP_TOKEN"; }; f' \
    clone -q --depth 1 https://github.com/millotp/millotdotapp.git ../millotdotapp
fi
for folder in ../millotdotapp/bobine .; do
  (cd "$folder" && npx --yes @yarnpkg/cli-dist@4.19.0 install --immutable)
done
