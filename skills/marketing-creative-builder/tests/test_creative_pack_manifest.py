"""Contract regression tests for optional brand-aware creative pack metadata.

Run with Python and jsonschema: python -m unittest discover
-s skills/marketing-creative-builder/tests
"""

from copy import deepcopy
import json
from pathlib import Path
import unittest

from jsonschema import Draft202012Validator


SCHEMA = json.loads(
    (Path(__file__).resolve().parents[1] / "assets/creative-pack-manifest.schema.json")
    .read_text(encoding="utf-8")
)


class CreativePackManifestTest(unittest.TestCase):
    """Keep legacy packs valid while checking the new brand-aware behavior."""

    def setUp(self):
        Draft202012Validator.check_schema(SCHEMA)
        self.validator = Draft202012Validator(SCHEMA)
        self.legacy = {
            "schema_version": "1.0", "launch_id": "launch", "pack_id": "pack",
            "status": "approved_for_routing", "channel": "Instagram",
            "artifacts": [{
                "artifact_id": "a", "format": "reel", "variant_id": "v1",
                "files": ["video.mp4"], "copy": {}, "cta": "Request access",
                "approval_status": "approved",
            }],
            "claims": [], "external_state_changed": False,
        }
        self.pack = deepcopy(self.legacy)
        self.pack["brand_context"] = {
            "status": "approved", "basis": "scoped_research",
            "reference": "docs/brand/brand-and-communication.md",
            "revision": "1", "evidence_refs": ["run-01:E-1"],
        }
        self.pack["artifacts"][0]["creative_intent"] = {
            "objective": "discovery", "segment": "new visitors",
            "audience_relationship": "unfamiliar", "follower_status": "follower",
            "evidence_refs": ["run-01:E-1"],
            "measurement": {
                "primary_metric": "qualified requests", "denominator": "visits",
                "window": "seven days", "tracking_status": "planned",
            },
        }

    def test_legacy_manifest_still_valid(self):
        self.assertTrue(self.validator.is_valid(self.legacy))

    def test_follower_does_not_imply_familiarity_or_product_use(self):
        self.assertTrue(self.validator.is_valid(self.pack))

    def test_brand_gap_allows_draft_but_blocks_routing(self):
        self.pack["brand_context"] = {
            "status": "missing", "basis": "gap", "gap": "Audience language unknown",
            "evidence_refs": [],
        }
        self.assertFalse(self.validator.is_valid(self.pack))
        self.pack["status"] = "review_required"
        self.assertTrue(self.validator.is_valid(self.pack))

    def test_scoped_research_claim_requires_evidence(self):
        self.pack["brand_context"]["evidence_refs"] = []
        self.assertFalse(self.validator.is_valid(self.pack))

    def test_approved_existing_brand_can_be_reused(self):
        self.pack["brand_context"].update(basis="existing_approved", evidence_refs=[])
        self.assertTrue(self.validator.is_valid(self.pack))

    def test_new_pack_requires_per_piece_objective(self):
        del self.pack["artifacts"][0]["creative_intent"]
        self.assertFalse(self.validator.is_valid(self.pack))

    def test_other_objective_must_explain_itself(self):
        intent = self.pack["artifacts"][0]["creative_intent"]
        intent["objective"] = "other"
        self.assertFalse(self.validator.is_valid(self.pack))
        intent["objective_detail"] = "Tell current users about a service change"
        self.assertTrue(self.validator.is_valid(self.pack))

    def test_ready_pack_requires_approved_artifact(self):
        self.pack["artifacts"][0]["approval_status"] = "draft"
        self.assertFalse(self.validator.is_valid(self.pack))

    def test_manifest_cannot_authorize_external_state_change(self):
        self.pack["external_state_changed"] = True
        self.assertFalse(self.validator.is_valid(self.pack))
