#!/bin/zsh
cd '/Volumes/My Passport/MemePartyGame' || exit 1
MPG_NODE="$(command -v node)"
if [[ -z "$MPG_NODE" && -x '/Applications/ChatGPT.app/Contents/Resources/node' ]]; then
  MPG_NODE='/Applications/ChatGPT.app/Contents/Resources/node'
fi
if [[ -z "$MPG_NODE" ]]; then
  echo 'Install Node 24 to run Caption Club.'
  exit 1
fi
exec env HOST=0.0.0.0 "$MPG_NODE" scripts/server.js
