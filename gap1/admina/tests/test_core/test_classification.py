#
#
#
# Unless required by applicable law or agreed to in writing, software
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.

"""Tests for domains.data_sovereignty.classification module."""

from admina.domains.data_sovereignty.classification import DataClassifier, SensitivityLevel


class TestDataClassifier:
    def test_no_pii(self):
        classifier = DataClassifier()
        result = classifier.classify(pii_categories=[])
        assert result["level"] == SensitivityLevel.INTERNAL.value
        assert result["pii_found"] == []

    def test_email_pii(self):
        classifier = DataClassifier()
        result = classifier.classify(pii_categories=["email"])
        assert result["level"] == SensitivityLevel.CONFIDENTIAL.value

    def test_credit_card_pii(self):
        classifier = DataClassifier()
        result = classifier.classify(pii_categories=["credit_card"])
        assert result["level"] == SensitivityLevel.CONFIDENTIAL.value

    def test_restricted_pii(self):
        classifier = DataClassifier()
        result = classifier.classify(pii_categories=["medical"])
        assert result["level"] == SensitivityLevel.RESTRICTED.value

    def test_mixed_pii_takes_highest(self):
        classifier = DataClassifier()
        result = classifier.classify(pii_categories=["email", "medical"])
        assert result["level"] == SensitivityLevel.RESTRICTED.value

    def test_custom_default_level(self):
        classifier = DataClassifier(default_level=SensitivityLevel.PUBLIC)
        result = classifier.classify(pii_categories=[])
        assert result["level"] == SensitivityLevel.PUBLIC.value

    def test_stats(self):
        classifier = DataClassifier()
        classifier.classify(pii_categories=[])
        classifier.classify(pii_categories=["email"])
        assert classifier.get_stats()["classifications_total"] == 2
