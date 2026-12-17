#!/bin/sh
set -eu
cd "$(dirname "$0")"
cc -std=c11 -O3 -ffp-contract=off app.c kernel.c -o tavi-desktop -lm -ldl -l:libcairo.so.2 -l:libgtk-3.so.0 -l:libgobject-2.0.so.0 -l:libglib-2.0.so.0
