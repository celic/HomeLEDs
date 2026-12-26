#!/bin/bash
# Takes back what the Setup screen added to FPP. Safe to run twice.
# A reinstall keeps everything, so the windows still work afterwards.
[ "${FPP_PLUGIN_REINSTALL}" = "1" ] && exit 0
php "$(dirname "$0")/../fpp-window-lights/scripts/remove.php"
exit 0
