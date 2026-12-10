#!/bin/bash
cd "$(dirname "$0")"
python3 -c "import PIL, certifi" 2>/dev/null || python3 -m pip install --quiet --user pillow certifi
python3 app.py
