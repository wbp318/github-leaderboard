# Player models for the 3D mode

The live 3D view uses the CC0 humanoid in `humanoid/` (licence beside it). The notes below are for trying a different model in the spike page.

Drop a rigged hockey player here as `player.glb` and open
`/web/3d/spike.html?model=/web/3d/models/player.glb`. With no model, the page draws the built-in
shapes instead.

What it needs from the file:

- **glTF 2.0 / GLB**, one character with a skeleton (a humanoid rig is best).
- **Animations** (as named clips in the file): an idle or stance, and a skate, glide, run, or walk loop.
  Clips are chosen by name (`idle|stand`, `skate|glide|run|walk`), and the move clip is sped up with the skater.
- **Materials** named like `jersey`, `shirt`, `uniform`, `cloth`, `torso`, or `body` are tinted to the
  team's colour; the rest keep their textures. A white or grey jersey texture tints best.
- Roughly 10,000 to 40,000 triangles and textures of 2048 px or less keep it at 60 fps with 12 players.
- It is scaled to 6.4 ft tall (`&size=`), and `&yaw=90` turns it if it faces the wrong way (it should
  face +X when it loads).
- **Licence:** it must allow putting the file in a public MIT repository (CC0, or a licence that
  allows redistribution), or keep it out of git (`web/3d/models/*.glb` is for your own copy).
