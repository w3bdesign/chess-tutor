"""Chess Tutor core: engine analysis, deterministic move explanations, and game flow.

Originally chess-tutor-v2's package; v3 carries its own copy so it runs on its own.
The chess engine (Stockfish via chess-api.com) is the authority for every evaluation;
explanations are computed from engine lines and board facts, never generated.
"""

__version__ = "0.1.0"
