#!/bin/sh
# Starts YouTube's token provider on the task's loopback address, then the worker. The provider stops with the task.
node /opt/bgutil/server/build/main.js --host 127.0.0.1 --port 4416 >/tmp/bgutil.log 2>&1 &
# give it a moment to listen; the worker does not depend on it for site jobs
sleep 2
exec node worker.mjs
