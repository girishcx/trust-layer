#!/bin/sh
# One command: runs the baseline tasks on haiku, sonnet and the deliberately weak "basic" model,
# prints each prompt / reply / validation step, then the results table. Raw replies go to results/.
cd "$(dirname "$0")" && node eval.js -v haiku sonnet basic
