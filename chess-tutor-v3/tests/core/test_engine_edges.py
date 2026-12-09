"""Edge cases of the engine layer: the chess-api.com socket, hybrid decisions,
LLM reply parsing and the teaching text. All offline."""

from __future__ import annotations

import json
from typing import Any

import pytest
import websockets
from chess_tutor.config import Settings
from chess_tutor.engine import chess_api, llm
from chess_tutor.engine.chess_api import ChessApiProvider, _build_analysis
from chess_tutor.engine.hybrid import (
    SOURCE_ENGINE_ONLY,
    HybridEngine,
    MoveDecision,
    centipawn_loss,
    evaluate_choice,
)
from chess_tutor.engine.llm import (
    LLMClient,
    LLMError,
    MoveProposal,
    make_openai_client,
    parse_move_response,
)
from chess_tutor.engine.models import Analysis, CandidateLine
from chess_tutor.engine.provider import AnalysisError, AnalysisProvider
from chess_tutor.engine.teaching import _pv_san_text, why_not_move, why_this_move

START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"


def _line(uci: str, cp: int | None = 0, *, mate: int | None = None, pv: list[str] | None = None):
    return CandidateLine(move_uci=uci, move_san=None, score_cp=cp, mate=mate, pv=pv or [], rank=1)


# -- chess-api.com socket ------------------------------------------------------------- #
class FakeSocket:
    """Stands in for a websockets connection: replays queued frames, then a close or timeout."""

    def __init__(self, frames: list[Any], end: BaseException) -> None:
        self.frames = list(frames)
        self.end = end
        self.sent: list[dict[str, Any]] = []

    async def __aenter__(self) -> FakeSocket:
        return self

    async def __aexit__(self, *exc: object) -> None:
        return None

    async def send(self, raw: str) -> None:
        self.sent.append(json.loads(raw))

    async def recv(self) -> Any:
        if self.frames:
            return self.frames.pop(0)
        raise self.end


def _connect(monkeypatch: pytest.MonkeyPatch, socket: FakeSocket) -> list[str]:
    urls: list[str] = []

    def connect(url: str) -> FakeSocket:
        urls.append(url)
        return socket

    monkeypatch.setattr(chess_api.websockets, "connect", connect)
    return urls


def _msg(move: str, cp: int, depth: int = 10, kind: str = "move") -> str:
    return json.dumps({"type": kind, "move": move, "centipawns": cp, "depth": depth})


def test_provider_streams_until_bestmove_and_clamps_the_request(monkeypatch) -> None:
    socket = FakeSocket(
        [
            _msg("e2e4", 30),
            "not json",  # skipped
            json.dumps(["a", "list"]),  # not an object: skipped
            _msg("d2d4", 20),
            _msg("e2e4", 35, depth=12, kind="bestmove"),
            _msg("g1f3", 99),  # after bestmove: never read
        ],
        end=TimeoutError(),
    )
    urls = _connect(monkeypatch, socket)
    analysis = ChessApiProvider("wss://example.test/v1").analyse(START, multipv=99, depth=99)
    assert urls == ["wss://example.test/v1"]
    assert socket.sent == [{"fen": START, "variants": 5, "depth": 18}]
    assert [c.move_uci for c in analysis.candidates] == ["e2e4", "d2d4"]
    assert analysis.best is not None and analysis.best.score_cp == 35
    assert analysis.depth == 12


@pytest.mark.parametrize(
    "end", [TimeoutError(), websockets.ConnectionClosed(None, None)], ids=["timeout", "closed"]
)
def test_provider_keeps_what_arrived_before_the_stream_ends(monkeypatch, end) -> None:
    _connect(monkeypatch, FakeSocket([_msg("e2e4", 30)], end=end))
    analysis = ChessApiProvider().analyse(START, multipv=0, depth=0)
    assert [c.move_uci for c in analysis.candidates] == ["e2e4"]


def test_provider_reports_no_candidates(monkeypatch) -> None:
    _connect(monkeypatch, FakeSocket([json.dumps({"type": "info"})], end=TimeoutError()))
    with pytest.raises(AnalysisError, match="no candidate moves"):
        ChessApiProvider().analyse(START, multipv=3, depth=10)


def test_provider_reports_connection_failures(monkeypatch) -> None:
    def connect(url: str) -> FakeSocket:
        raise OSError("DNS failure")

    monkeypatch.setattr(chess_api.websockets, "connect", connect)
    with pytest.raises(AnalysisError, match="Could not reach chess-api.com"):
        ChessApiProvider().analyse(START, multipv=3, depth=10)


def test_build_analysis_keeps_the_deeper_message_and_reads_lan() -> None:
    messages = [
        {"type": "move", "move": "e2e4", "centipawns": 50, "depth": 14},
        {"type": "move", "move": "e2e4", "centipawns": 10, "depth": 8},  # shallower: ignored
        {"type": "move", "lan": "d2d4", "eval": "not a number", "depth": 9},  # lan only, no score
    ]
    analysis = _build_analysis(START, messages, multipv=3)
    by_move = {c.move_uci: c for c in analysis.candidates}
    assert by_move["e2e4"].score_cp == 50
    assert by_move["d2d4"].score_cp is None


def test_unconvertible_numbers_are_ignored() -> None:
    assert chess_api._as_int("abc") is None
    assert chess_api._as_int(None) is None
    assert chess_api._as_int("12.6") == 13


# -- hybrid decisions ----------------------------------------------------------------- #
def test_being_mated_scores_below_any_material_loss() -> None:
    best = _line("e2e4", 0)
    mated = _line("f2f3", None, mate=-2)
    assert centipawn_loss(best, mated) > 50_000


def test_an_empty_analysis_cannot_decide_a_move() -> None:
    with pytest.raises(ValueError, match="no candidates"):
        evaluate_choice(Analysis(fen=START, candidates=[]), None, blunder_threshold_cp=80)


class _Provider(AnalysisProvider):
    def analyse(self, fen: str, *, multipv: int, depth: int) -> Analysis:
        return Analysis(fen=fen, candidates=[_line("e2e4", 30)])


class _LLM:
    def __init__(self, error: bool) -> None:
        self.error = error

    def propose_move(self, fen: str, analysis: Analysis) -> MoveProposal:
        if self.error:
            raise LLMError("quota exceeded")
        return MoveProposal(move_uci="e2e4", summary="Centre.", comments=[])


def _settings(key: str | None) -> Settings:
    return Settings(
        openai_api_key=key,
        openai_base_url="http://llm.test/v1",
        openai_model="m",
        chess_api_ws_url="wss://x",
        chess_api_depth=10,
        multipv=2,
        blunder_threshold_cp=50,
    )


def test_engine_from_settings_builds_the_llm_only_with_a_key() -> None:
    with_key = HybridEngine.from_settings(_settings("sk-test"), _Provider())
    assert with_key.has_llm
    assert not HybridEngine.from_settings(_settings(None), _Provider()).has_llm


def test_propose_degrades_to_none_without_an_llm_or_when_it_fails() -> None:
    from typing import cast

    analysis = _Provider().analyse(START, multipv=1, depth=1)
    assert HybridEngine(_Provider()).propose(START, analysis) is None
    failing = HybridEngine(_Provider(), llm=cast(LLMClient, _LLM(error=True)))
    assert failing.propose(START, analysis) is None
    working = HybridEngine(_Provider(), llm=cast(LLMClient, _LLM(error=False)))
    proposal = working.propose(START, analysis)
    assert proposal is not None and proposal.move_uci == "e2e4"


# -- LLM replies ---------------------------------------------------------------------- #
def _analysis() -> Analysis:
    return Analysis(
        fen=START,
        candidates=[
            CandidateLine(move_uci="e2e4", move_san="e4", score_cp=30, pv=[], rank=1),
            CandidateLine(move_uci="d2d4", move_san="d4", score_cp=20, pv=[], rank=2),
        ],
    )


def test_reply_that_is_a_json_list_falls_back_to_scanning_the_text() -> None:
    proposal = parse_move_response('["I like e2e4"]', _analysis())
    assert proposal.move_uci == "e2e4"
    assert proposal.comments == []


@pytest.mark.parametrize(
    "text",
    ['Sure: {"recommended": [1, 2} ... play d2d4', 'Answer: ["x"] {"a"} d2d4 is good'],
    ids=["broken-inner-json", "list-then-broken-object"],
)
def test_unusable_embedded_json_still_finds_a_candidate_move(text: str) -> None:
    assert parse_move_response(text, _analysis()).move_uci == "d2d4"


def test_comparisons_that_are_not_a_list_or_not_objects_are_ignored() -> None:
    not_a_list = parse_move_response('{"recommended": "e2e4", "comparisons": "e4"}', _analysis())
    assert not_a_list.comments == []
    mixed = parse_move_response(
        '{"recommended": "e2e4", "comparisons": ["oops", {"move": "d2d4", "comment": "Solid."}]}',
        _analysis(),
    )
    assert [c.move_uci for c in mixed.comments] == ["d2d4"]


def test_an_unresolvable_comparison_is_skipped_when_recovering_the_move() -> None:
    reply = '{"comparisons": [{"move": "h2h4", "comment": "?"}, {"move": "d4", "comment": "ok"}]}'
    assert parse_move_response(reply, _analysis()).move_uci == "d2d4"


def test_a_reply_without_choices_is_an_error() -> None:
    class _Empty:
        choices: list[Any] = []

    class _Client:
        class chat:  # noqa: N801 - mimics the SDK's attribute path
            class completions:  # noqa: N801
                @staticmethod
                def create(**_: Any) -> _Empty:
                    return _Empty()

    client = LLMClient(api_key="k", base_url="http://x", model="m", client=_Client())
    with pytest.raises(LLMError, match="no message content"):
        client.propose_move(START, _analysis())


def test_openai_client_sends_the_configured_auth_scheme() -> None:
    bearer = make_openai_client(api_key="sk-1", base_url="http://llm.test/v1")
    assert bearer.api_key == "sk-1"
    keyed = make_openai_client(api_key="sk-2", base_url="http://llm.test/v1", auth_scheme="Key")
    assert keyed.default_headers["Authorization"] == "Key sk-2"
    built = LLMClient(api_key="sk-3", base_url="http://llm.test/v1", model="m")
    assert built._client.api_key == "sk-3"
    assert llm.make_openai_client is make_openai_client


# -- teaching text -------------------------------------------------------------------- #
def test_pv_text_falls_back_to_uci_for_a_bad_position_or_line() -> None:
    line = _line("e2e4", pv=["e2e4", "e7e5"])
    assert _pv_san_text("not a fen", line) == "e2e4 e7e5"
    assert _pv_san_text(START, _line("e2e4", pv=["e7e5", "zz", "g1f3"])) == "e4 e5"
    assert _pv_san_text(START, _line("e2e4", pv=["e7e5", "e1e8"])) == "e4 e5"  # illegal: stop


def _decision(**kw: Any) -> MoveDecision:
    base: dict[str, Any] = {
        "move_uci": "e2e4",
        "source": SOURCE_ENGINE_ONLY,
        "vetoed": False,
        "reason": "",
        "loss_cp": 0,
        "analysis": _analysis(),
        "proposal": None,
    }
    base.update(kw)
    return MoveDecision(**base)


def test_why_this_move_always_says_something() -> None:
    off_list = _decision(move_uci="h2h4", analysis=Analysis(fen=START, candidates=[]))
    assert why_this_move(off_list) == "Playing h2h4."
    quiet = MoveProposal(move_uci="e2e4", summary="", comments=[])
    text = why_this_move(_decision(proposal=quiet))
    assert text == "Engine evaluation after e4: +0.30."


def test_why_not_needs_a_move() -> None:
    assert "is not among the engine's top" in why_not_move(_analysis(), "  ")
