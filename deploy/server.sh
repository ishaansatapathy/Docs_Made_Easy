#!/bin/sh
# Once on a new server with Ubuntu: Docker, and room to build in. "npm run deploy -- --first ubuntu@address" runs it there.
set -eu
sudo apt-get update -qq
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq docker.io docker-compose-v2 docker-buildx
sudo usermod -aG docker "$USER"
# Building takes more memory than running.
if ! swapon --show | grep -q .; then
  sudo fallocate -l 3G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile >/dev/null
  sudo swapon /swapfile
  echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
fi
mkdir -p docs
chmod 700 docs
echo 'The server is ready. Now write docs/.env there.'
