#
#
#
# Unless required by applicable law or agreed to in writing, software
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.

"""Admina — Data Sovereignty Domain.

PII redaction, data residency, and classification.

PIIRedactor depends on ``spacy`` (the ``[nlp]`` extra) and is loaded
lazily via PEP 562 ``__getattr__`` so importing this package never
fails on a pure-SDK install.
"""

from __future__ import annotations

from typing import TYPE_CHECKING

from admina.domains.data_sovereignty.classification import DataClassifier, SensitivityLevel
from admina.domains.data_sovereignty.residency import ResidencyEnforcer

if TYPE_CHECKING:  # pragma: no cover
    from admina.domains.data_sovereignty.pii import PIIRedactor

__all__ = ["PIIRedactor", "ResidencyEnforcer", "DataClassifier", "SensitivityLevel"]


def __getattr__(name: str):
    if name == "PIIRedactor":
        from admina.domains.data_sovereignty.pii import PIIRedactor

        return PIIRedactor
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")
