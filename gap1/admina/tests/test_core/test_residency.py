#
#
#
# Unless required by applicable law or agreed to in writing, software
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.

"""Tests for domains.data_sovereignty.residency module."""

from admina.domains.data_sovereignty.residency import ResidencyEnforcer


class TestResidencyEnforcer:
    def test_allowed_zone(self):
        enforcer = ResidencyEnforcer(allowed_zones=["local", "eu"])
        result = enforcer.check(source_zone="local")
        assert result["allowed"] is True

    def test_blocked_zone(self):
        enforcer = ResidencyEnforcer(allowed_zones=["local", "eu"])
        result = enforcer.check(source_zone="us-east-1")
        assert result["allowed"] is False

    def test_outbound_transfer_blocked(self):
        enforcer = ResidencyEnforcer(allowed_zones=["local", "eu"], block_outbound=True)
        result = enforcer.check(source_zone="local", target_zone="us-east-1")
        assert result["allowed"] is False
        assert "blocked" in result

    def test_outbound_transfer_allowed_when_disabled(self):
        enforcer = ResidencyEnforcer(allowed_zones=["local", "eu"], block_outbound=False)
        result = enforcer.check(source_zone="local", target_zone="us-east-1")
        assert result["allowed"] is True

    def test_intra_zone_transfer(self):
        enforcer = ResidencyEnforcer(allowed_zones=["local", "eu"])
        result = enforcer.check(source_zone="eu", target_zone="eu")
        assert result["allowed"] is True

    def test_stats(self):
        enforcer = ResidencyEnforcer()
        enforcer.check(source_zone="local")
        enforcer.check(source_zone="us-east-1")
        stats = enforcer.get_stats()
        assert stats["checks_total"] == 2
        assert stats["violations_total"] == 1
