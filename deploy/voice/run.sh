#!/bin/bash
# Starts the voices and asks the site for lessons to speak. After ten minutes without one the computer turns itself off: every hour costs money.
# Somebody who works here writes "touch ~/voice/stay". Then it stays on for three hours.
cd ~/voice || exit 1
python=$PWD/lab/vox/env/bin/python
LD_LIBRARY_PATH=$("$python" -c 'import nvidia.cublas.lib as a, nvidia.cudnn.lib as b; print(list(a.__path__)[0] + ":" + list(b.__path__)[0])')
export LD_LIBRARY_PATH LAB_REST=86400 TOKENIZERS_PARALLELISM=false
(cd lab/app && exec "$python" -W ignore server.py) &
for _ in $(seq 120); do curl -sf -m 2 localhost:5190/alive >/dev/null && break; sleep 1; done
# The site has its own copy of every recording. Here they are only kept for a while.
find lab/data/spoken site/art/raw/voice -type f -mtime +7 -delete 2>/dev/null
(cd site && node pipeline/studio.mjs "$SITE" --idle 10)
sleep 5
[ -n "$(find stay -mmin -180 2>/dev/null)" ] || sudo systemctl poweroff
