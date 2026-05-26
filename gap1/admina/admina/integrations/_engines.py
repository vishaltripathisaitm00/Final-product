#
#
#
# Unless required by applicable law or agreed to in writing, software
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.

"""Shared lazy-loaded governance engines for integration callbacks.

Thread-safe via module-level lock. Engines are created once on first use.
"""

from __future__ import annotations

import threading

_lock = threading.Lock()
_firewall = None
_pii_redactor = None
_loop_breaker = None


def get_firewall():
    """Return the shared InjectionFirewall instance."""
    global _firewall
    if _firewall is None:
        with _lock:
            if _firewall is None:
                from admina.domains.agent_security.firewall import InjectionFirewall

                _firewall = InjectionFirewall()
    return _firewall


def get_pii_redactor():
    """Return the shared PIIRedactor instance."""
    global _pii_redactor
    if _pii_redactor is None:
        with _lock:
            if _pii_redactor is None:
                from admina.domains.data_sovereignty.pii import PIIRedactor

                _pii_redactor = PIIRedactor()
    return _pii_redactor


def get_loop_breaker():
    """Return the shared LoopBreaker instance."""
    global _loop_breaker
    if _loop_breaker is None:
        with _lock:
            if _loop_breaker is None:
                from admina.domains.agent_security.loop_breaker import LoopBreaker

                _loop_breaker = LoopBreaker()
    return _loop_breaker
