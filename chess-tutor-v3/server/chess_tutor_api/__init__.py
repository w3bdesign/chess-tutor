"""Chess Tutor v3 API: a thin web layer over the chess-tutor-v2 core.

Nothing about chess, analysis or explanations is implemented here. The v2
``GameController`` (pygame-free) owns game flow; this package only drives it
from an asyncio loop and turns its state into JSON for the React front-end.
"""
