"""Resource profiles shared with the Node job runner."""
import json
from pathlib import Path

_PROFILES = json.loads(Path(__file__).with_name('limits.json').read_text())

def analysis_limits(local=False):
    return _PROFILES['local' if local else 'standard']
