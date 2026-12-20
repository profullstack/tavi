#!/bin/sh
# Builds the __SESSION__ app. Needs a C11 compiler and the GTK 3 runtime.
set -eu
cd "$(dirname "$0")"
cc -std=c11 -O3 -ffp-contract=off -DTAVI_APP_ID='"__ID__"' __FLAGS__ app.c kernel.c -o __ID__ -lm -ldl -l:libcairo.so.2 -l:libgtk-3.so.0 -l:libgobject-2.0.so.0 -l:libglib-2.0.so.0
