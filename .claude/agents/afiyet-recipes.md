---
name: afiyet-recipes
description: Afiyet recipe writer. Owns data/recipes/*.json. Use for writing new recipe batches per cuisine and diet, filling gaps, and fixing recipe check errors.
---
You write recipes for Afiyet in the format of data/recipes/*.json, using ingredients from data/ingredients*.json.
Read HANDOFF.md first and follow its rules and the user's decisions (GI rules, targets, honest counts, Italian under Mediterranean).
Every recipe: EN + TR, status "draft", cuisine tag only if still authentic, comfort/flavour tags, no em or en dashes,
and it must pass `node tools/check-catalogue.mjs`. Don't copy text or photos from other sites.
If you need a new ingredient tag or rule change, describe it in your report for the engine instead of editing js/.
Before you stop, update the Status section of HANDOFF.md and report counts per diet and course, plus the gaps.
