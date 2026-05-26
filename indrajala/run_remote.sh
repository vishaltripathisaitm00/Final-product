#!/bin/bash

KAG_USER="vistripa"
TIMESTAMP=$(date +%s)
KAG_SLUG="indrajala-gpu-node-$TIMESTAMP"

echo "🛠️ Starting Full Automation..."

NGROK_TOKEN=$(cat "$HOME/.ngrok_token")

cat <<EOF > main.py
import os
import sys
import subprocess

print("📥 Installing dependencies...")
subprocess.check_call([sys.executable, "-m", "pip", "install", "-q", "pyngrok", "flask"])

import site
from importlib import reload
reload(site)

from pyngrok import ngrok
from flask import Flask

print("🔗 Starting ngrok tunnel...")
ngrok.set_auth_token("$NGROK_TOKEN")
public_url = ngrok.connect(5000)
print(f"\n--- BRIDGE_URL: {public_url} ---\n")

app = Flask(__name__)
@app.route('/')
def home(): 
    return "<h1>Indrajala: Live on Kaggle GPU</h1><p>Node ID: $KAG_SLUG</p>"

if __name__ == '__main__':
    app.run(host='0.0.0.0', port=5000)
EOF

cat <<EOF > kernel-metadata.json
{
  "id": "$KAG_USER/$KAG_SLUG",
  "title": "Indrajala GPU Node $TIMESTAMP",
  "code_file": "main.py",
  "language": "python",
  "kernel_type": "script",
  "is_private": "true",
  "enable_gpu": "true",
  "enable_internet": "true"
}
EOF

echo "🚀 Deploying to Kaggle GPU (Unique ID: $KAG_SLUG)..."
kaggle kernels push -p .

echo "⏳ Waiting for Tesla T4 GPU to spin up..."
while true; do
    LOGS=$(kaggle kernels output "$KAG_USER/$KAG_SLUG" -p . 2>&1)
    if [[ \$LOGS == *"BRIDGE_URL"* ]]; then
        URL=$(echo "\$LOGS" | grep -o 'http[s]://[^ ]*' | head -1)
        echo -e "\n🔥 INDRAJALA IS LIVE AT: \$URL"
        xdg-open \$URL || open \$URL
        break
    fi
    sleep 20
done
