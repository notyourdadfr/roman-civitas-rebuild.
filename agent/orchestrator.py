import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
AGENT = ROOT / "agent"

def load(name):
    return json.loads((AGENT / name).read_text(encoding="utf-8"))

def plan(config, queue):
    if config.get("repository") != "notyourdadfr/roman-civitas-rebuild.":
        raise ValueError("Repository mismatch")
    if set(config.get("allowed_game_files", [])) != {"playtest.html", "qa/browser.cjs"}:
        raise ValueError("Unexpected write scope")
    if "index.html" not in config.get("protected_files", []):
        raise ValueError("Main game protection missing")
    if config.get("max_attempts") != 3 or config.get("target_daily_usd") != 0.5:
        raise ValueError("Unexpected safety configuration")
    if not isinstance(queue, list):
        raise ValueError("Invalid task queue")
    task = next((t for t in queue if t.get("status") == "pending"), None)
    return {"enabled": config.get("enabled") is True, "task": task,
            "mode": "planning_only", "api_calls": 0, "writes": 0}

def main():
    result = plan(load("config.json"), load("task_queue.json"))
    print(json.dumps(result, indent=2))
    if result["enabled"]:
        print("Execution blocked: provider and enforced budget controls not implemented.", file=sys.stderr)
        return 2
    return 0

if __name__ == "__main__":
    sys.exit(main())
