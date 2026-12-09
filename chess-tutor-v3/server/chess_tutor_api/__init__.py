"""Chess Tutor v3 API: a thin web layer over the ``chess_tutor`` engine core.

Nothing about chess, analysis or explanations is implemented here. The
``GameController`` (pygame-free) owns game flow; this package only drives it
from an asyncio loop and turns its state into JSON for the React front-end.
"""
