---
name: prototype
description: Build a few crude playable versions that test one hypothesis about the game, so the best one can be picked.
user-invocable: true
disable-model-invocation: true
---
# Prototype

A prototype run tests one hypothesis about the game by letting the user play it. The user plays a few
versions, and the one they like best settles the hypothesis.

## The hypothesis
State it in one sentence before building. If it isn't clear from the conversation, ask for it in one
question.

## Build
Start three Sonnet agents on high effort, in parallel, each making one version. Use three.js for 3D,
or plain 2D.

- The versions differ only in the thing being tested.
- Include only what the hypothesis needs. Leave everything else out or as limited as possible.
- Make it very simple to play.
- Keep the feel of a game: very simple characters in a very simple world. A button that raises a
  number does not count.

## Hand over
Play each version from start to finish yourself before handing it over. Publish each as a private
page, and keep it out of the repository.

The first message is a buffet: the links to the games, so the user can jump straight in and say what
they like and don't like. Leave out how to play, what is being tested and any other explanation. Give
those only afterwards, when the user wants them.
