#!/bin/bash
# Looks every five minutes whether this computer is on for nothing, for example because the voices did not start. Then it turns it off.
[ -z "$(find "$1/voice/stay" -mmin -180 2>/dev/null)" ] || exit 0
up=$(cut -d. -f1 /proc/uptime)
# Nobody listens to new lessons for eight hours without a break. If somebody does, the site turns it on again.
if ! systemctl is-active -q voice.service || [ "$up" -gt 28800 ]; then systemctl poweroff; fi
