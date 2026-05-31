"""
Temporal Knowledge Graph — Mem0 + Zep Pattern (April 2025)
==========================================================
Maintains (entity, relation, entity, t_start, t_end) quintuples.

Enables time-aware graph queries so the agent never confuses
'pod X crashed last week' with 'pod X is currently healthy'.
Supports bitemporal indexing (valid-time + transaction-time).

No external graph DB required — runs entirely in-process with
optional JSON persistence.  Designed to be layered under HippoRAG2.
"""
from __future__ import annotations

import json
import logging
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, Iterator, List, Optional, Tuple

logger = logging.getLogger("indrajala.temporal_kg")


@dataclass
class TemporalFact:
    """
    A timestamped, expirable knowledge triple.

    subject:    the entity this fact describes
    predicate:  the relation type
    object_:    the related entity or value
    t_start:    unix timestamp when this fact became valid (defaults to now)
    t_end:      unix timestamp when this fact expires (None = still valid)
    confidence: 0.0–1.0 belief score
    source:     provenance (agent / sensor / user)
    tx_time:    when the system recorded this fact (immutable after insert)
    """
    id:         str
    subject:    str
    predicate:  str
    object_:    str
    t_start:    float
    t_end:      Optional[float]  = None
    confidence: float            = 1.0
    source:     str              = ""
    tx_time:    float            = field(default_factory=time.time)
    metadata:   Dict[str, Any]  = field(default_factory=dict)

    def is_valid_at(self, t: float) -> bool:
        return self.t_start <= t and (self.t_end is None or self.t_end > t)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "id": self.id, "subject": self.subject,
            "predicate": self.predicate, "object_": self.object_,
            "t_start": self.t_start, "t_end": self.t_end,
            "confidence": self.confidence, "source": self.source,
            "tx_time": self.tx_time, "metadata": self.metadata,
        }

    @staticmethod
    def from_dict(d: Dict[str, Any]) -> "TemporalFact":
        return TemporalFact(**d)

    def __repr__(self) -> str:
        valid = f"[{self.t_start:.0f}→{self.t_end or '∞'}]"
        return f"({self.subject} --{self.predicate}--> {self.object_}) {valid} conf={self.confidence:.2f}"


class TemporalKnowledgeGraph:
    """
    Temporal knowledge graph with bitemporal querying.

    Indexing:  facts stored in three dicts for O(1) lookup by subject / object / predicate.
    Querying:  temporal scoping applied at query time — past, present, or arbitrary t.
    Reasoning: multi-hop traversal with optional confidence thresholding.
    """

    def __init__(self, persist_path: Optional[str] = None) -> None:
        self._facts:       Dict[str, TemporalFact]         = {}  # id → fact
        self._by_subject:  Dict[str, List[str]]             = {}  # subject → [ids]
        self._by_object:   Dict[str, List[str]]             = {}  # object → [ids]
        self._by_predicate: Dict[str, List[str]]            = {}  # predicate → [ids]
        self._path         = Path(persist_path) if persist_path else None
        self._loaded       = False

    # ── Persistence ────────────────────────────────────────────────────────────

    def _ensure_loaded(self) -> None:
        if self._loaded or not self._path:
            return
        self._loaded = True
        if self._path.exists():
            try:
                raw = json.loads(self._path.read_text())
                for d in raw.get("facts", []):
                    self._index(TemporalFact.from_dict(d))
                logger.info("Temporal KG loaded: %d facts", len(self._facts))
            except Exception as e:
                logger.warning("Temporal KG corrupt, starting fresh: %s", e)

    def _index(self, fact: TemporalFact) -> None:
        self._facts[fact.id] = fact
        self._by_subject.setdefault(fact.subject, []).append(fact.id)
        self._by_object.setdefault(fact.object_, []).append(fact.id)
        self._by_predicate.setdefault(fact.predicate, []).append(fact.id)

    def _persist(self) -> None:
        if not self._path:
            return
        try:
            self._path.parent.mkdir(parents=True, exist_ok=True)
            self._path.write_text(json.dumps({"facts": [f.to_dict() for f in self._facts.values()]}, indent=2))
        except Exception as e:
            logger.warning("Temporal KG persist failed: %s", e)

    # ── Write ──────────────────────────────────────────────────────────────────

    def add_fact(
        self,
        subject:    str,
        predicate:  str,
        object_:    str,
        t_start:    Optional[float] = None,
        t_end:      Optional[float] = None,
        confidence: float           = 1.0,
        source:     str             = "",
        metadata:   Optional[Dict[str, Any]] = None,
        auto_expire_existing: bool  = True,
    ) -> TemporalFact:
        """
        Add a new fact.  If auto_expire_existing is True, any existing open-ended
        fact with the same (subject, predicate, object_) is expired at t_start,
        preventing conflicting concurrent truths.
        """
        self._ensure_loaded()
        t_start = t_start or time.time()
        fid = f"f_{subject[:8]}_{predicate[:6]}_{int(t_start*1000)%1_000_000}"

        if auto_expire_existing:
            for existing_id in self._by_subject.get(subject, []):
                ef = self._facts.get(existing_id)
                if (ef and ef.predicate == predicate
                        and ef.object_ == object_
                        and ef.t_end is None
                        and ef.t_start < t_start):
                    ef.t_end = t_start  # close out the old fact

        fact = TemporalFact(
            id=fid, subject=subject, predicate=predicate, object_=object_,
            t_start=t_start, t_end=t_end, confidence=confidence,
            source=source, metadata=metadata or {},
        )
        self._index(fact)
        self._persist()
        return fact

    def expire_fact(self, fact_id: str, t: Optional[float] = None) -> None:
        """Explicitly close a fact."""
        self._ensure_loaded()
        if fact_id in self._facts:
            self._facts[fact_id].t_end = t or time.time()
            self._persist()

    # ── Query ──────────────────────────────────────────────────────────────────

    def query(
        self,
        subject:    Optional[str]   = None,
        predicate:  Optional[str]   = None,
        object_:    Optional[str]   = None,
        at_time:    Optional[float] = None,    # None = current time
        min_confidence: float       = 0.0,
        include_expired: bool       = False,
    ) -> List[TemporalFact]:
        """
        Temporal-scoped query. All non-None parameters are AND-filtered.
        at_time=None means 'now'; at_time=-1 means 'all time'.
        """
        self._ensure_loaded()
        t_ref = None if at_time == -1 else (at_time or time.time())

        # Start from smallest candidate set
        if subject:
            candidates = [self._facts[i] for i in self._by_subject.get(subject, []) if i in self._facts]
        elif object_:
            candidates = [self._facts[i] for i in self._by_object.get(object_, []) if i in self._facts]
        elif predicate:
            candidates = [self._facts[i] for i in self._by_predicate.get(predicate, []) if i in self._facts]
        else:
            candidates = list(self._facts.values())

        results = []
        for f in candidates:
            if predicate  and f.predicate != predicate:  continue
            if object_    and f.object_   != object_:    continue
            if subject    and f.subject   != subject:    continue
            if f.confidence < min_confidence:             continue
            if t_ref is not None and not f.is_valid_at(t_ref):
                if not include_expired:
                    continue
            results.append(f)

        results.sort(key=lambda x: x.t_start, reverse=True)
        return results

    def multi_hop(
        self,
        start:      str,
        depth:      int             = 2,
        at_time:    Optional[float] = None,
        min_confidence: float       = 0.5,
    ) -> List[Tuple[List[str], TemporalFact]]:
        """
        BFS multi-hop traversal from start entity.
        Returns list of (path, leaf_fact) tuples.
        Example: 'namespace/prod' →[has_pod]→ 'pod-x' →[logs_contain]→ 'OOMKilled'
        """
        self._ensure_loaded()
        t_ref = at_time or time.time()

        results: List[Tuple[List[str], TemporalFact]] = []
        visited = set()
        queue   = [(start, [start], 0)]

        while queue:
            entity, path, d = queue.pop(0)
            if entity in visited or d > depth:
                continue
            visited.add(entity)

            for fid in self._by_subject.get(entity, []):
                fact = self._facts.get(fid)
                if not fact or not fact.is_valid_at(t_ref):
                    continue
                if fact.confidence < min_confidence:
                    continue
                new_path = path + [fact.predicate, fact.object_]
                results.append((new_path, fact))
                if d + 1 <= depth:
                    queue.append((fact.object_, new_path, d + 1))

        return results

    def snapshot(self, at_time: Optional[float] = None) -> List[TemporalFact]:
        """All currently valid facts at a given moment."""
        return self.query(at_time=at_time)

    def diff(self, t1: float, t2: float) -> Dict[str, List[TemporalFact]]:
        """What changed between t1 and t2?"""
        self._ensure_loaded()
        added:   List[TemporalFact] = []
        expired: List[TemporalFact] = []
        for f in self._facts.values():
            if t1 <= f.t_start < t2:
                added.append(f)
            if f.t_end is not None and t1 <= f.t_end < t2:
                expired.append(f)
        return {"added": added, "expired": expired}

    def stats(self) -> Dict[str, Any]:
        self._ensure_loaded()
        now    = time.time()
        active = sum(1 for f in self._facts.values() if f.is_valid_at(now))
        return {
            "total_facts": len(self._facts),
            "active_facts": active,
            "expired_facts": len(self._facts) - active,
            "unique_subjects": len(self._by_subject),
            "unique_predicates": len(self._by_predicate),
        }
