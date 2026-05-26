#
#
#
# Unless required by applicable law or agreed to in writing, software
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.

"""Admina — Agent Security Domain.

Loop breaker, anti-injection firewall, and governance proxy.

LoopBreaker depends on ``numpy`` and ``scikit-learn`` (the ``[nlp]``
extra) and is loaded lazily via PEP 562 ``__getattr__`` so importing
this package never fails on a pure-SDK install.
"""

from __future__ import annotations

from typing import TYPE_CHECKING

from admina.domains.agent_security.firewall import InjectionFirewall

if TYPE_CHECKING:  # pragma: no cover
    from admina.domains.agent_security.loop_breaker import LoopBreaker

__all__ = ["LoopBreaker", "InjectionFirewall"]


def __getattr__(name: str):
    if name == "LoopBreaker":
        from admina.domains.agent_security.loop_breaker import LoopBreaker

        return LoopBreaker
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")
