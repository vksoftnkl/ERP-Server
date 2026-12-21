#!/bin/bash
# The "VK Nex Update" icon: runs vknex-update in this Terminal window (it asks for your
# password: updates need administrator rights), then waits so the result can be read.
echo "VK Nex Update"
echo "Type your password when asked."
echo
sudo /opt/vknex/updater/vknex-update update
code=$?
echo
read -r -p "Press Enter to close this window..." _
exit "$code"
