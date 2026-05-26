#
#
#
# Unless required by applicable law or agreed to in writing, software
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.

"""Admina plugin system.

Provides abstract base classes for all 9 plugin interfaces.
Community developers extend these to add new model adapters,
data connectors, governance guards, and more.
"""

from __future__ import annotations

from admina.plugins.base import (
    BaseAlertChannel,
    BaseAuthProvider,
    BaseComplianceTemplate,
    BaseDataConnector,
    BaseForensicStore,
    BaseGovernanceGuard,
    BaseModelAdapter,
    BasePIIEngine,
    BaseTransportAdapter,
)
from admina.plugins.registry import PLUGIN_TYPES, PluginRegistry

__all__ = [
    "BaseModelAdapter",
    "BaseDataConnector",
    "BaseGovernanceGuard",
    "BaseComplianceTemplate",
    "BaseTransportAdapter",
    "BaseForensicStore",
    "BaseAuthProvider",
    "BasePIIEngine",
    "BaseAlertChannel",
    "PluginRegistry",
    "PLUGIN_TYPES",
]
