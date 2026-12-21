# Afiyet safe substitutions: the Stevia code

The user calls this system the **Stevia code**: researched replacements that keep a dish in its cuisine while it fits a condition. The machine-readable list is `data/stevia-code.json` (ratios, dish types, modes unlocked).

Written by the recipes session on 2026-12-19. These are the swaps used when a dish is adapted for a
condition so that the cuisine stays recognisable. All recipes stay drafts until a dietitian reviews them.
"Rule" means the swap needs a change in js/rules.js; "recipe" means the swap is written into the recipe itself.

## Sugar and sweeteners
| Instead of | Use | For | Notes |
|---|---|---|---|
| sugar, honey, molasses | ripe low-sugar fruit (pear, apple, berries, quince) | GI, diabetes, hypoglycaemia, heart, gout, Hashimoto | First choice: no sweetener at all. |
| sugar where it is not structural (pelte, granita, puddings, drinks) | pure stevia, ingredient `stevia` | same | User decision 2026-12-19. Amount "taste" plus a step saying how much sugar it stands for. |
| sugar in jams, membrillo, meringue, caramel | none: these dishes are not adapted | | Sugar is what makes them set. Write a fruit-only dessert instead. |
| erythritol blends ("keto sugar", many monk fruit or stevia blends) | never use | heart in particular | 2023 Cleveland Clinic / Nature Medicine data link erythritol to clotting and cardiac events. Specify **pure** stevia. |
| honey for gout | stevia or fruit | gout | Honey is mostly fructose, which raises uric acid. Rule: add 'honey' to gout.forbid. |

## Flour and starch
| Instead of | Use | For |
|---|---|---|
| wheat flour in cakes, loaves, crumbs | almond flour 1:1 + 1 egg (also GI), hazelnut flour | Hashimoto, coeliac, diabetes, keto, GI |
| wheat flour in flatbreads, fritters, batters | chickpea flour, 3/4 of the weight (not GI) | Hashimoto, coeliac, diabetes, heart, gout |
| wheat flour in crêpes, pancakes | buckwheat flour 1:1 (not GI; certified GF for coeliac) | Hashimoto, coeliac, diabetes, heart |
| wheat flour in muffins, pancakes | coconut flour, 1/4-1/3 of the weight + extra egg (not heart) | Hashimoto, coeliac, keto, diabetes |
| white flour, pasta, bread | whole-wheat versions 1:1 (still gluten) | diabetes, hypoglycaemia, heart |
| flour to thicken sauces | reduce the sauce, purée some of the vegetables, egg-lemon (avgolemono), tahini, or emulsify by shaking (pil-pil) | all modes |
| breadcrumbs | ground almonds, or skip | Hashimoto, coeliac |
| white rice, bulgur | basmati (GI), cauliflower rice (not GI), more vegetables | GI, diabetes |
| pasta | whole-wheat pasta (diabetes, heart), zucchini ribbons (Hashimoto, keto; cooked for GI) | |

## Dairy
| Instead of | Use | For |
|---|---|---|
| yogurt | lactose-free yogurt, then coconut or almond yogurt (engine swap) | GI, lactose-free |
| yogurt | plant yogurt of any kind (soy, pea, coconut, almond) | vegan without GI |
| butter | olive oil | heart, diabetes, vegan |
| cream | blended white beans or cashews (not GI), lactose-free yogurt (GI) | heart, vegan |
| full-fat cheese | small amounts of low-fat cheese, or nutritional yeast for vegans | heart, diabetes |

## Salt
| Instead of | Use | For | Notes |
|---|---|---|---|
| salt, olives, capers, cured meat | lemon, sumac, herbs, garlic (not GI), toasted seeds | heart | |
| Dijon or other prepared mustard | pure mustard powder, ingredient `mustard-powder`: 1 tsp powder for 1 tbsp prepared, mixed with the vinegar or lemon juice of the recipe and left 10 minutes | heart; not GI (mustard is a spice) | Checked: prepared mustard has about 55 mg sodium per tsp ([University of Iowa Health Care](https://uihc.org/educational-resources/sodium-salt-kidney-stones), which also suggests dry mustard as a salt-free flavouring); the ratio is from [University of Nebraska-Lincoln](https://food.unl.edu/ingredient-substitutions), given for cooked mixtures. **Unverified:** the ratio in cold dressings, the 10 minute rest, and an exact sodium figure for the powder. Choose a pack with no added salt or wheat flour. |
| salt | **not** potassium salt substitutes | heart | Risk of high potassium with kidney disease, heart failure, ACE inhibitors, ARBs or potassium-sparing diuretics. Never suggest them in the app. |

## Protein
| Instead of | Use | For |
|---|---|---|
| beef, pork, lamb | lentils, chickpeas, beans, tofu, eggs, low-fat dairy | gout (plant protein does not raise gout risk; low-fat dairy is protective) |
| red meat | fish, poultry, legumes | heart |
| poultry, legumes | lamb, white fish, egg | GI (user decision) |
| raw or rare meat, fish, egg | fully cooked | TB |

## Flavour without spice (GI)
GI forbids all spices, cinnamon included, with one exception: **fresh ginger is allowed** (user decision 2026-12-19, for chemotherapy nausea; ground ginger stays blocked). Use instead: lemon zest,
fresh dill, parsley, mint, basil, bay leaf in the cooking water, vanilla, rosewater, orange blossom water, a little olive oil.

## Open questions for the dietitian
- Gout and cherries: some evidence that cherries reduce attacks. Candidate for more cherry desserts in gout menus.
