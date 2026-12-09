"""Game flow: the front-end-agnostic controller and its pure view helpers.

``GameController`` owns the board, the opponent (local engine or Lichess),
reviews and coaching, and publishes immutable ``CoachState`` snapshots.
``view`` turns a snapshot into what is shown for the selected ply.
"""
