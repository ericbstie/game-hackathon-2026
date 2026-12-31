"""Every colour a model can have. Each is a ramp of five, from the deepest shadow to the highlight. Shadows lean to plum
and navy and light leans to cream, never to black, grey or plain white: that is most of what makes it look painted."""

import numpy as np

F = np.float32


def rgb(text):
    return np.array([[int(c[i : i + 2], 16) / 255 for i in (1, 3, 5)] for c in text.split()], F)


RAMPS = {
    name: rgb(ramp)
    for name, ramp in dict(
        # white machines
        porcelain="#5a5e86 #a9abc8 #ebebf1 #fbfaf8 #ffffff",
        slate="#141830 #1e3450 #2c5a70 #528a94 #94c0bc",
        bottle="#132c40 #245862 #3f8e88 #7fc0a6 #ccecd0",
        # metal
        brass="#332130 #764e30 #bd8c38 #e8c662 #fff3bc",
        gold="#5c2a2c #a8581e #eea22c #ffd45e #fff4b8",
        copper="#2c1a33 #6e3238 #b45b34 #e29356 #ffd9a6",
        rust="#341632 #702e36 #a84c30 #d07c4c #f0b88a",
        iron="#15182c #2a3350 #47566e #7a8ea0 #c0d0d4",
        steel="#1e2440 #405070 #8094a4 #b8c8cc #f0f6ee",
        # paint, cloth, leather
        cream="#4a3048 #8f6c64 #cfb588 #ebdab0 #fdf6da",
        ochre="#35203a #7a4438 #c08538 #e3b45a #f8e0a0",
        teal="#191c40 #25475e #3f7c80 #7db2a4 #c8e4c8",
        scarf="#2c0d34 #6e1840 #ba2f48 #e8645a #ffb092",
        glove="#2c1230 #5e2034 #983a30 #c86444 #eea27a",
        leather="#1f1426 #48282f #74412f #a06844 #d0a272",
        rubber="#10101f #20233c #353a54 #5a6278 #96a2b0",
        wood="#2a1828 #5c382e #97633a #c69358 #ebca96",
        dial="#584a50 #a89880 #f0e4c4 #fff8e0 #ffffff",
        dark="#07060e #0c0a18 #141124 #1e1a30 #2a2440",
        # ground
        stone="#2a1a34 #54344a #8a5c5a #ba8a74 #e6bf98",
        grey_stone="#1c1c3a #38405e #626e86 #929ea6 #c8ccc0",
        dust="#4a2a3c #8a5548 #c48a5e #e4b884 #f8dcb0",
        basalt="#100c20 #221a36 #3a3054 #5a4c70 #8c7c98",
        ice="#28366e #4a6cac #84b4d8 #bfe4ee #f4fffc",
        steam="#6868c2 #a096e6 #cbbdfa #e9e0ff #ffffff",
        obsidian="#05030c #0d0818 #181026 #2c1f42 #e6d8ee",
        # light
        ember="#c23a18 #ec6a1c #ffa032 #ffd062 #fff2b4",
        lemon="#c8860e #f4bc1c #ffe14a #fff3a4 #fffde6",
        crystal="#127c98 #26b8c4 #62ecdc #aefaee #f4fffa",
    ).items()
}
"""These shine by themselves in the game, and get no ink."""
GLOWS = {"ember", "crystal", "lemon"}
"""How much the light glints on it. Everything else is matt."""
SHINE = dict(
    porcelain=0.3,
    bottle=0.7,
    brass=0.9,
    gold=1.0,
    copper=0.8,
    iron=0.6,
    steel=0.9,
    rubber=0.25,
    leather=0.2,
    wood=0.15,
    glove=0.12,
    obsidian=1.0,
)
"""The odd stroke of the opposite temperature: warm in the light, cool in the shadow."""
WARM, COOL = np.array((1.0, 0.74, 0.62), F), np.array((0.22, 0.36, 0.62), F)


def tint(ramp, tone):
    """The colour on a ramp (or on one ramp per point) at a tone from 0 to 1."""
    x = np.clip(tone, 0, 1) * 4
    k = np.minimum(x.astype(int), 3)
    f = (x - k)[:, None]
    f = f * f * (3 - 2 * f)
    if ramp.ndim == 2:
        return ramp[k] * (1 - f) + ramp[k + 1] * f
    i = np.arange(len(k))
    return ramp[i, k] * (1 - f) + ramp[i, k + 1] * f
