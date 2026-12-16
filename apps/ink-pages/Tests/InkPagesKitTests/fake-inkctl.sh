#!/bin/sh
# The fake inkctl of InkctlTests: runs the body the test wrote, with inkctl's own arguments.
# It is a committed file because Linux refuses to start a script that is still open for writing,
# and a child another test starts at that moment holds such a file open (ETXTBSY, #905).
. "$FAKE_INKCTL_BODY"
