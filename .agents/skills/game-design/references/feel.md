# Game feel

Numbers are starting values to tune by playing, not laws.

## Test room first
Build a plain space where moving and acting is pleasant with no goal, and tune there. Spacing sets
feel: crowded is clumsy, sparse is trivial. Check: predictable result, instant feedback, easy to
start and long to master, weight on impact, and fun to watch even when failing.

## Controls
- Respond on the next frame. Animation never holds input back.
- **Ease in and out** of speed; stop faster than you start.
- **Input buffering:** remember a press made slightly early (about 0.1 s).
- **Coyote time:** allow a jump slightly after leaving a ledge (about 0.1 s).
- **Float the peak:** lower gravity at the top of a jump.
- **Corner correction:** nudge the player past edges they barely clipped.
- **Forgiving targets:** snap and aim assist slightly larger than what is drawn.

## Camera
- Smooth following (lerp) and look ahead toward where the player is going.
- **Screen shake by trauma:** events add 0.2 to 0.5 to a value capped at 1 that falls steadily; shake by its square or cube, driven by smooth noise. In 3D shake by rotation only.
- **Easy smoothing:** each frame `x += (target − x) × 0.1` (0.01 slow, 0.5 near instant). Scale by frame time.
- **Framing:** the player never leaves view, the target stays in if possible, points of interest only nudge.
- **FOV** widens with speed and kicks on impact.
- In first person keep bob and shake small, and offer to turn them off: they cause motion sickness.
- The held tool sways, lags, recoils and dips as the player moves and acts.

## Feedback
Answer every action with several cues at once, sized to its importance. Save the big ones for big things.
- **Hit pause:** freeze a few frames on impact.
- **Flash** the thing that was hit; **knock it back**.
- **Particles** at the point of contact.
- **Squash and stretch,** keeping volume.
- **Overshoot and settle** for things that appear: scale past full size, then ease back.
- **Permanence:** leave marks, debris and finished work behind.
- **Numbers and labels** that pop, only when they help a decision.

## Placing a building
Ghost follows the aim and snaps to the spot; one colour for allowed and another for blocked, plus a
shape or icon for players who cannot tell the colours apart; say why it is blocked; on confirm it
rises or plops with overshoot, dust, a sound and a small camera kick; then it starts visibly working.

## Animation
The ones that matter most in games: **anticipation** (short, or it feels like lag), **follow-through**
and **overlapping action**, **easing**, **arcs**, **secondary action** (idle fidgets), **exaggeration**
and clear **silhouettes**. Nothing important stands completely still.

## Sound
- Every verb has a sound. Silence reads as broken.
- Vary pitch and sample a little so repeats do not grate.
- Layer: a sharp start, a body, a tail.
- Pitch rising in a chain or combo tells progress.
- Duck music and ambience under important sounds.
- Music follows the state of play.
