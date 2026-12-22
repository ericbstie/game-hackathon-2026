---
name: context-overview
description: Show the important instructions in the project that affect every decision.
user-invocable: true
disable-model-invocation: true
---
# Context overview

Show the user which instructions exist in the project and shape every decision, so they know what is
being followed and can spot anything that is wrong, missing or in conflict.

## Find the instructions
Look everywhere you can reach: the project's instructions, project memory, the instruction files and
skills in the repository, the project chat and its threads, and this conversation. Don't ask the user
for things you can find out yourself. Check that each instruction still applies before you list it.

## Response
Phrase your response like this:

```
<high level brief explanation of how the project is currently being guided, without code references (~1-3 sentences)>

**How we work together**
1. <one very short sentence>

**How the game gets built**
2. <one very short sentence>

**Only said in chat**
3. <one very short sentence>
```

- **How we work together** covers saved instructions about how to talk, decide and act.
- **How the game gets built** covers saved instructions about the game itself, its code and its repository.
- **Only said in chat** covers instructions the user gave that are not saved anywhere, so later sessions may miss them.

## Style
- List only the few instructions that matter most, at a high level.
- Each item is one very short sentence that is easy to take in at a glance.
- Use plain words and spell things out. No compressed or difficult words, and no code references.
- Number the items in one running list, so the user can answer by number.
- If two instructions disagree, say so in one of the items.
- Write "Nothing." under an empty group.

Do not change, save or delete anything until the user says so. Let the user drive further questioning.
