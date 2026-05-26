#!/usr/bin/env python3
import os
import subprocess
import time
import datetime
import logging
from logging.handlers import RotatingFileHandler

# ==================== CONFIGURATION ====================
REPO_PATH = "/home/vistripa/Documents/product-development/final-product"
CHECK_INTERVAL_SECONDS = 30  # How often to check for changes
QUIET_PERIOD_SECONDS = 10     # Cooldown: wait for changes to settle before pushing
LOG_FILE = os.path.join(REPO_PATH, "autosync.log")
# =======================================================

# Set up rotating log handler (max 5MB per file, keep 3 backups)
logger = logging.getLogger("AutoSync")
logger.setLevel(logging.INFO)
handler = RotatingFileHandler(LOG_FILE, maxBytes=5 * 1024 * 1024, backupCount=3)
formatter = logging.Formatter('%(asctime)s - %(levelname)s - %(message)s')
handler.setFormatter(formatter)
logger.addHandler(handler)

# Also log to console
console = logging.StreamHandler()
console.setFormatter(formatter)
logger.addHandler(console)

def run_git_command(args):
    """Runs a git command and returns stdout and return code."""
    try:
        result = subprocess.run(
            ["git"] + args,
            cwd=REPO_PATH,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            check=True
        )
        return result.stdout.strip(), 0
    except subprocess.CalledProcessError as e:
        logger.error(f"Git command failed: git {' '.join(args)}")
        logger.error(f"Stdout: {e.stdout.strip()}")
        logger.error(f"Stderr: {e.stderr.strip()}")
        return e.stderr.strip(), e.returncode

def has_changes():
    """Checks if there are any untracked, modified, or deleted files."""
    stdout, code = run_git_command(["status", "--porcelain"])
    if code == 0 and stdout:
        # Filter out the log file itself to avoid self-triggering loops
        lines = [line for line in stdout.splitlines() if "autosync.log" not in line]
        return len(lines) > 0
    return False

def get_changed_files_summary():
    """Returns a short summary of modified/added files for the commit message."""
    stdout, code = run_git_command(["status", "--porcelain"])
    if code == 0 and stdout:
        lines = [line.strip() for line in stdout.splitlines() if "autosync.log" not in line]
        if not lines:
            return ""
        if len(lines) <= 5:
            return "\nFiles changed:\n" + "\n".join([f"- {l}" for l in lines])
        else:
            return f"\n{len(lines)} files changed."
    return ""

def sync_to_github():
    """Stages, commits, and pushes any local changes to GitHub."""
    logger.info("Changes detected! Starting quiet-period cooldown to let edits settle...")
    time.sleep(QUIET_PERIOD_SECONDS)
    
    # Re-verify changes are still present after the quiet period
    if not has_changes():
        logger.info("Changes resolved during quiet period. Aborting sync.")
        return

    logger.info("Staging all changes...")
    # Stage everything (Git will respect .gitignore automatically)
    _, stage_code = run_git_command(["add", "."])
    if stage_code != 0:
        logger.error("Failed to stage files. Will retry in the next cycle.")
        return

    # Create timestamped commit message
    timestamp = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    summary = get_changed_files_summary()
    commit_msg = f"chore(auto-sync): update workspace at {timestamp}{summary}"
    
    logger.info(f"Committing changes: {commit_msg.splitlines()[0]}")
    _, commit_code = run_git_command(["commit", "-m", commit_msg])
    if commit_code != 0:
        logger.error("Failed to commit changes. Staging reset.")
        run_git_command(["reset"])
        return

    logger.info("Pushing to GitHub remote...")
    push_out, push_code = run_git_command(["push", "origin", "main"])
    if push_code == 0:
        logger.info("Successfully synced changes to GitHub!")
    else:
        logger.error("Push failed. Rolling back commit to keep local workspace in sync.")
        # Undo the commit but keep files staged so we can retry later
        run_git_command(["reset", "--soft", "HEAD~1"])

def main():
    logger.info("==========================================")
    logger.info("Starting Git Auto-Sync Daemon...")
    logger.info(f"Repository Path: {REPO_PATH}")
    logger.info(f"Monitoring Interval: {CHECK_INTERVAL_SECONDS}s")
    logger.info(f"Log File: {LOG_FILE}")
    logger.info("==========================================")

    # Initial network and git check
    _, code = run_git_command(["rev-parse", "--is-inside-work-tree"])
    if code != 0:
        logger.critical("Not a valid Git repository! Exiting.")
        return

    while True:
        try:
            if has_changes():
                sync_to_github()
        except KeyboardInterrupt:
            logger.info("Auto-Sync Daemon stopped manually by user.")
            break
        except Exception as e:
            logger.error(f"Unexpected error in sync loop: {str(e)}")
        
        time.sleep(CHECK_INTERVAL_SECONDS)

if __name__ == "__main__":
    main()
