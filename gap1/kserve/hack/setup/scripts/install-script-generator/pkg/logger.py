#!/usr/bin/env python3

#
#
#
# Unless required by applicable law or agreed to in writing, software
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.

"""Logging utilities with color support."""

import sys


class Colors:
    """ANSI color codes for terminal output."""

    BLUE = "\033[94m"
    GREEN = "\033[92m"
    RED = "\033[91m"
    RESET = "\033[0m"


def log_info(msg: str):
    """Log informational message in blue.

    Args:
        msg: Message to log
    """
    print(f"{Colors.BLUE}[INFO]{Colors.RESET} {msg}")


def log_success(msg: str):
    """Log success message in green.

    Args:
        msg: Message to log
    """
    print(f"{Colors.GREEN}[SUCCESS]{Colors.RESET} {msg}")


def log_error(msg: str):
    """Log error message in red to stderr.

    Args:
        msg: Message to log
    """
    print(f"{Colors.RED}[ERROR]{Colors.RESET} {msg}", file=sys.stderr)
