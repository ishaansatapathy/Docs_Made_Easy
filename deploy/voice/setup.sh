#!/bin/bash
# On the rented computer with a graphics card (Ubuntu 24.04 at AWS): everything the voices need. "npm run deploy -- voice ..." runs it there.
# It can run again at any time: what is there already stays.
set -euo pipefail
cd ~/voice
# While this file is young, the computer does not turn itself off.
touch stay
export DEBIAN_FRONTEND=noninteractive PATH="$HOME/.local/bin:$PATH"
command -v ffmpeg >/dev/null || { sudo apt-get update -qq; sudo apt-get install -yqq ffmpeg curl xz-utils ubuntu-drivers-common; }
if ! nvidia-smi >/dev/null 2>&1; then
  sudo ubuntu-drivers install --gpgpu
  kind=$(dpkg-query -W -f '${Package}\n' 'nvidia-headless-no-dkms-*' | grep -oE '[0-9]+-server' | tail -1)
  sudo apt-get install -yqq "nvidia-utils-$kind"
  sudo modprobe nvidia
fi
nvidia-smi --query-gpu=name,memory.total,driver_version --format=csv,noheader
NODE=v24.15.0
if [ "$(node --version 2>/dev/null)" != "$NODE" ]; then
  f="node-$NODE-linux-x64.tar.xz"
  curl -fsSLO "https://nodejs.org/dist/$NODE/$f"
  curl -fsSL "https://nodejs.org/dist/$NODE/SHASUMS256.txt" | grep " $f\$" | sha256sum -c --quiet
  sudo tar -xJf "$f" -C /usr/local --strip-components=1 --no-same-owner
  rm "$f"
fi
command -v uv >/dev/null || curl -LsSf https://astral.sh/uv/install.sh | sh
[ -x lab/vox/env/bin/python ] || uv venv -q --python 3.12 lab/vox/env
# The same versions as at home. They were tested together.
uv pip install -q --python lab/vox/env/bin/python --torch-backend=cu124 torch==2.6.0 torchaudio==2.6.0 voxcpm==2.0.3 transformers==5.27.1 tokenizers==0.23.3 safetensors==0.8.0 faster-whisper==1.2.1 ctranslate2==4.9.5 \
  nvidia-cublas-cu12 nvidia-cudnn-cu12 numpy==1.26.4 scipy==1.17.1 librosa==0.11.0 soundfile==0.14.0 fastapi==0.163.2 uvicorn==0.58.0 python-multipart==0.0.37 huggingface_hub
# The models that everybody may have come from their makers. Only what has learned from the teachers comes from home.
cd lab/models
if ! sha256sum -c --quiet --status sums.txt 2>/dev/null; then
  ../vox/env/bin/python - <<'P'
from huggingface_hub import snapshot_download
snapshot_download('openbmb/VoxCPM2', local_dir='VoxCPM2')
snapshot_download('Systran/faster-whisper-large-v3', local_dir='whisper')
P
  sha256sum -c --quiet sums.txt
fi
cd ~/voice
for f in voice.service voice-guard.service voice-guard.timer; do sed "s|HOME|$HOME|g; s|USER|$USER|g" "site/deploy/voice/$f" | sudo tee "/etc/systemd/system/$f" >/dev/null; done
sudo systemctl daemon-reload
sudo systemctl enable -q voice.service voice-guard.timer
sudo systemctl restart voice-guard.timer voice.service
echo 'The voices are ready. They speak as soon as the site has a lesson for them.'
