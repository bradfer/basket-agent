# Basket household pilot

[Documentation](README.md) · [Approval rules](adr/0002-exact-approval.md) · [Experiment register](handover-core-vs-experiments.md)

**Supervised internal trial only.** External recruitment is paused.
Use an ordinary list. Household members keep control of purchases.
Keep personal details, raw receipts and observations outside this repository.

## What counts as a useful decision?

Apply the [household principle](household-interest.md). Ask what the household
would have done with its ordinary list and what changed after the review.
A deliberate choice left open can be a good outcome. A skipped item that
causes a second trip is a miss. Include time spent correcting the review.
If the alternative is unknown, leave the benefit unmeasured.

## Start a shop

> Here is our usual list. Flag likely duplicates and anything we might
> already have. Ask only when an answer would change the list. Leave
> anything we want to choose ourselves open for the shop.

Return one grouped review with **Buy**, **Check** and **Choose in store**.
If two people ask for milk, clarify the quantity once. If someone wants
to pick coffee in the shop, keep it visible and outside the proposed
total. Missing prices stay unknown. The household checks labels and any
dietary requirements independently. Basket cannot verify safety.

## First household · four ordinary shops
1. Before review, keep the usual list and mark any deliberate in-store
   choices. Record who prepared it and a rough time estimate.
2. Check supplied information for duplicates, stock already at home,
   missing needs and unacceptable swaps. Ask only about consequential
   uncertainty. Never infer stock, safety or permission from silence.
3. Show one grouped review. Leave protected choices open. A named
   adult checks the final cart and handles any purchase outside Basket.
4. After shopping, ask what changed and who had to follow up. Record
   confirmed catches, false alarms, misses, effort by person and whether
   an open choice was lost. Unknown stays unknown. No raw receipts.
5. For shops two to four record who initiated reuse before prompting.
   Treat internal results as usability evidence only. Keep the external
   five-household threshold separate.

## Record one row per shop in the private log

| Shop | Main question | Evidence to capture |
| --- | --- | --- |
| 1 | What did this change? | Usual preparation effort and time until the first useful decision |
| 2 | Did anyone choose to repeat it? | Initiator, prompts and questions repeated |
| 3 | Who did the work? | Minutes and follow-ups for each person, including corrections |
| 4 | Would each person use it again? | What each would keep, drop or change |

Record catches only when someone confirms what they would otherwise
have done. A duplicate suggestion alone is a flag. Count unnecessary
flags and lost choices separately. Leave unobserved fields blank.

## External recruitment (paused)

The later five-household trial has a separate threshold. Screen for
a recent shopping mistake or a person who carries the remembering.
Prioritise costly wrong-item decisions, coordination work or a shared
deadline. Ask what went wrong, what it cost, who remembered and what
they already tried. Keep allergy decisions with the household.

The trial succeeds if at least three of five households return unprompted
by week four, identify a prevented mistake in their own words and would
change behaviour or pay something. Praise without reuse warrants
simplifying or stopping. Internal use does not count toward this threshold.

## Optional materials

<details>
<summary>Earlier templates for planning, substitutions and weekly review</summary>

These are optional draft prompts. Time estimates are targets. The host
would need to implement any storage, export or deletion described below.
The four-shop protocol above takes precedence.

## 1. The 60-Second Shop Check — Copy and Paste

Use this once a week, ideally before you write your list or open a shopping app. Paste it into the agent you already use, add your rough notes, and answer in short phrases. Messy is fine.

```text
Do my 60-second Basket shop check.

Ask me only these five things, one at a time, and keep it brief:
1. HAVE — What is already in the fridge, freezer and cupboards that we should use first?
2. NEED — What meals, school lunches, work lunches and routines do we need to cover this week?
3. OUT — What have we run out of, or nearly run out of?
4. AVOID THIS WEEK — What should we not buy again this week because we have enough, it went to waste, or nobody wanted it?
5. ONE TREAT / ONE EASY NIGHT — What is one thing that would make the week easier or nicer?

Then give me:
- USE FIRST: items at home to plan around, grouped by “use in the next 2 days” and “use later this week”
- BUY: one tidy list grouped by fruit and veg / fridge / freezer / cupboard / household / other
- DO NOT BUY: duplicates and likely waste, with a one-line reason for each
- CHECK BEFORE I DECIDE: anything unclear, missing, or where a swap might help

Rules:
- Do not add items I did not ask for without marking them as a suggestion.
- If two items do the same job, suggest keeping one and say why.
- Prefer quantities my household will finish over bigger packs that may go to waste.
- Do not claim live prices, stock, ordering or payment. I will shop and decide myself.
- End with an approval slip I can say yes, change, or no to.
```

**Example of a good messy start:**

> HAVE: chicken thighs, half a bag of carrots, rice, frozen peas, yoghurt, cheddar, eggs. NEED: dinners Mon–Thu, school lunches, Friday easy night. OUT: milk, bread, washing-up liquid. AVOID: more pasta, more bananas. EASY NIGHT: pizza or soup and toasties.

You do not need a perfect inventory. A photo of the fridge, a voice note while you unload the dishwasher, or three lines typed on the bus is enough to start.

---

## 2. Approval Slip Template

Nothing moves from “suggested” to “buy” until a person in the household says yes. Use this slip at the end of every shop check.

```text
BASKET APPROVAL SLIP
Week of: __________
Checked by: __________
Approved by: __________

USE FIRST AT HOME
[ ] ______________________________
[ ] ______________________________
[ ] ______________________________

BUY — APPROVED
Fruit and veg: ______________________________
Fridge: ______________________________
Freezer: ______________________________
Cupboard: ______________________________
Household: ______________________________
Other: ______________________________

SUGGESTED BUT NOT APPROVED YET
[ ] ______________________________  Reason: __________
[ ] ______________________________  Reason: __________

DO NOT BUY THIS WEEK
[ ] ______________________________  Reason: __________
[ ] ______________________________  Reason: __________

SWAPS I ACCEPT
Instead of __________, buy __________ because __________

MY DECISION
[ ] Yes — shop from this list
[ ] Change — edits marked above
[ ] No — redo the check with: __________

Notes for next week: ______________________________
```

**Household rule:** if it is not on the approved part of the slip, it is a suggestion, not an instruction. That one line prevents most duplicate buying and “why did we get this?” moments.

---

## 3. Substitution Card

Shops run out of things. Plans change. A child who loved a food last week may refuse it this week. This card keeps swaps sensible without a long debate in the aisle.

Keep it on the fridge, in a notes app, or paste it into your agent before you shop.

```text
BASKET SUBSTITUTION CARD
Household: __________
Updated: __________

IF THIS IS UNAVAILABLE OR POOR QUALITY, SWAP TO:
Fresh protein: __________  ->  __________  ->  __________
Milk / yoghurt / cheese: __________  ->  __________  ->  __________
Bread / wraps / rolls: __________  ->  __________  ->  __________
Fruit for lunches: __________  ->  __________  ->  __________
Veg for dinners: __________  ->  __________  ->  __________
School-lunch staple: __________  ->  __________  ->  __________
Easy-night meal: __________  ->  __________  ->  __________
Cleaning / household: __________  ->  __________  ->  __________

NEVER SWAP WITHOUT ASKING ME FIRST:
- ______________________________
- ______________________________
- ______________________________

SKIP IT ENTIRELY IF:
- We already have __________ at home
- The only option is a much bigger pack than we will finish
- The date is too short for when we plan to use it
- Nobody in the house is likely to eat / use it this week

PREFER:
[ ] Smaller pack we will finish   [ ] Larger pack only if we will freeze / share / use it twice
[ ] Own-brand is fine             [ ] Stick to the usual brand for: __________
[ ] Fresh                         [ ] Frozen is fine for: __________
```

**How to use it in the moment:** swap only within the row, check the “never swap without asking” list, and if in doubt, skip it and add it to next week’s check. A missing item is usually easier to fix than a cupboard full of the wrong thing.

*Note: this card records household preference only. It is not an allergen or medical safety record. Check labels yourself for anything that matters to your family.*

---

## 4. Pilot Weekly 1-Minute Report Form

One minute, once a week. That is the whole reporting burden for pilot families. Short answers are better than no answers.

```text
BASKET PILOT — WEEKLY 1-MINUTE REPORT
Week of: __________
Household name / code: __________

1. Did you do the 60-second shop check this week?
   [ ] Yes   [ ] Partly   [ ] No — why: __________

2. Did the list help you remember essentials?
   [ ] Yes   [ ] No change   [ ] No — what was missed: __________

3. Did you buy less of anything you already had?
   [ ] Yes: __________   [ ] No   [ ] Not sure

4. What went to waste this week, if anything?
   __________________________________________________

5. What swap worked well, or badly?
   __________________________________________________

6. How did the shop feel compared with a normal week?
   [ ] Calmer   [ ] About the same   [ ] More stressful — why: __________

7. Rough time saved or lost, if any:
   [ ] Saved time   [ ] No difference   [ ] Took longer

8. One thing Basket should do differently next week:
   __________________________________________________

9. Would you use the check again next week?
   [ ] Yes   [ ] Maybe   [ ] No

Anything else in one line: ______________________________
```

**What we learn from this:** whether the check fits real family life, whether waste and duplicates actually fall, and where the rules need to be clearer. We do not need perfect data. We need honest, regular signals.

---

## 5. Household Pack — Export and Delete Template

Your household information belongs to your household. A Household Pack is simply the saved preferences that make the check useful: usual staples, swap choices, “do not buy” habits, lunch routines, and notes like “Friday is easy night.”

You should be able to see it, take it with you, correct it, or delete it. Use this template to ask for any of those.

```text
HOUSEHOLD PACK REQUEST
Household name / code: __________
Requested by: __________
Date: __________

I WOULD LIKE TO:
[ ] SEE my Household Pack — show me everything saved about my household
[ ] EXPORT my Household Pack — give me a plain, readable copy I can keep
[ ] CORRECT my Household Pack — changes listed below
[ ] DELETE part of my Household Pack — items listed below
[ ] DELETE my whole Household Pack

CORRECTIONS / ITEMS TO DELETE:
- ______________________________
- ______________________________
- ______________________________

PLEASE CONFIRM:
[ ] What was shown / exported / changed / deleted
[ ] The date it was done
[ ] Whether anything was kept, and if so, what and why
[ ] How I can check the change took effect

Notes: ______________________________
```

**Pilot promise:**

- Nothing is saved to a Household Pack without the household agreeing first.
- Export means a plain copy a person can read, not a file only a specialist can open.
- Delete means delete — not hidden, not kept “just in case,” and confirmed back to the household.
- If anything must be kept for a legal or safety reason, say what, why, and for how long, in plain words.

---

## 6. Deal-Sense One-Pager

A deal is only a deal if your household uses the thing, in time, without waste. This one-pager helps you judge an offer in the aisle or on a screen, without needing live prices from Basket.

### The five deal-sense questions

1. **Will we finish it?** If the bigger pack will go stale, spoil, or sit in a cupboard for months, the smaller pack may be better value for your home.
2. **Do we already have it?** A bargain duplicate is still money and space tied up. Check the HAVE list first.
3. **What is the cost per use?** Compare like with like: per wash, per lunch, per meal, per 100g or per litre where the shelf label shows it. Use the label in front of you — Basket does not supply live prices.
4. **What does it replace?** A good swap replaces something else on the list. If it is an extra on top of everything else, call it a treat and decide openly.
5. **What is the waste risk?** Short dates, fussy weeks, travel, visitors and busy evenings all raise waste risk. The busier the week, the more a modest list wins.

### Quick verdicts

| Situation | Sensible call |
|---|---|
| Staple you use weekly, stores well, you are low at home | Stock up modestly |
| Fresh item, short date, no meal planned for it | Skip or buy the smallest amount |
| Bigger pack, small saving, likely waste | Buy the size you will finish |
| New product nobody has tried | Smallest pack first; treat it as a test |
| “Buy extra” offer on a treat | Decide as a treat, not as a saving |
| You cannot remember if you have it at home | Skip it this week; add it to the next check |

### The one-line test

> “If this were full price, would it still be on my approved list, in this quantity, for this week?”

If yes, an offer is a bonus. If no, the offer is doing the deciding — and that is exactly what Basket is here to prevent.

*Basket does not fetch live prices, compare shops for you, order, or pay. Deal-sense is a household judgement aid, used with the shelf label and your approved list.*

---

## 7. Freshness Grouped Review

Once a week, look at fresh food in groups rather than as one long list. Grouping makes “use this first” obvious and cuts the quiet waste at the back of the fridge.

Do this review during the 60-second check, or while putting shopping away.

```text
FRESHNESS GROUPED REVIEW
Date: __________
Reviewed by: __________

USE IN THE NEXT 2 DAYS
Item: __________  Plan: __________  Meal / lunch: __________
Item: __________  Plan: __________  Meal / lunch: __________
Item: __________  Plan: __________  Meal / lunch: __________

USE LATER THIS WEEK
Item: __________  Plan: __________  Meal / lunch: __________
Item: __________  Plan: __________  Meal / lunch: __________
Item: __________  Plan: __________  Meal / lunch: __________

FREEZE, COOK AHEAD, OR SHARE
Item: __________  Action: [ ] Freeze  [ ] Cook ahead  [ ] Share  [ ] Other: ______
Item: __________  Action: [ ] Freeze  [ ] Cook ahead  [ ] Share  [ ] Other: ______

CHECK THE DATE / QUALITY BEFORE USING
Item: __________  Note: ______________________________
Item: __________  Note: ______________________________

PROBABLY TOO MUCH — BUY LESS NEXT TIME
Item: __________  Buy instead: __________
Item: __________  Buy instead: __________

RAN OUT TOO SOON — BUY A LITTLE MORE NEXT TIME
Item: __________  Note: ______________________________
Item: __________  Note: ______________________________
```

### Simple grouping habits

- **Group by when, not just by what.** “Use by Wednesday” matters more than “is a vegetable.”
- **Pair a use-first item with a meal immediately.** An item without a plan is tomorrow’s waste.
- **Keep a visible use-first spot** in the fridge — one shelf, box or corner everyone knows to check.
- **Feed the result back into the next check.** “Too much” and “ran out” notes are how next week’s list gets smarter.

*This review is about planning and waste. It does not judge whether food is safe to eat. Use dates, storage guidance and your own judgement, and check labels yourself.*

---

</details>

<details>
<summary>Historical material · inactive invitation and earlier roadmap notes</summary>

Do not send this invitation. “Archived” below refers to exclusion from
pilot copy. The [experiment register](handover-core-vs-experiments.md)
records which work remains available for engineering review.

## 8. Agensi Listing — Busy-Family Outcome and Pilot Invite

> **DRAFT — NOT SENT.** This text is prepared for review only. Do not publish or send it until it has been approved in its exact final wording.

### Draft listing outcome copy

**Basket — weekly-shop rules for busy families**

Two jobs, school runs, and a fridge nobody has had time to look in properly? Basket adds tested weekly-shop rules to the agent you already use, so the list starts from what you have, covers the meals and lunches you actually need, and flags duplicates and likely waste before you shop.

In about a minute you get a use-first list, a tidy buy list, a do-not-buy list, and an approval slip. You keep the judgement. Basket does not check live prices, order, or pay for anything, and it makes no allergen or medical safety claims — you check labels and make the final call, as always.

Best for households where the shop is shared, rushed, or carried in one person’s head, and where “we already had that” and “we forgot the one thing we needed” happen in the same week.

**Plug in the rules. Keep the judgement.**

### Draft pilot invite

> **DRAFT — NOT SENT.**
>
> Hello,
>
> We are inviting a small number of busy families to try Basket, a personal project that adds weekly-shop rules to the agent you already use.
>
> The pilot is deliberately light: one 60-second shop check each week, an approval slip before you shop, and a 1-minute report afterwards telling us whether it helped. No ordering, no payment, and no live price checking — you shop as you normally do, with a clearer list.
>
> We are especially keen to hear from households with two working adults, where the list lives in one person’s head and waste or forgotten essentials are a regular frustration.
>
> Your household preferences stay yours: you can see them, export them in plain readable form, correct them, or delete them, and we will confirm what was done.
>
> If that sounds useful, reply and we will share the starter pack. If the timing is wrong, no follow-up chase — the weekly shop is busy enough already.
>
> Thank you for considering it.

**Before sending, confirm:** who it goes to, why they are receiving it, the exact final words, and that no live price, ordering, payment or allergen claim has crept in.

---

## 9. Discovery and Wallet — Roadmap Removal Note

**Decision: remove product discovery and wallet features from the Basket roadmap for this pilot phase.**

### Why

- The pilot question is narrow: does a checked list, built from what a household already has, make the weekly shop calmer and less wasteful? Discovery features — suggesting new products to try — pull in the opposite direction, towards buying more.
- A wallet or payment path would change the trust question entirely. Basket’s promise is that the household keeps the judgement and makes the final call. Adding payment would blur that line before the basic rules have earned trust in real homes.
- Both would demand claims Basket is not making in this phase: live prices, live stock, shop availability and safe checkout. Making those claims well is a different project from helping a family write a better list.
- Busy families do not need more to browse. They need less to carry in their heads.

### What stays

- The 60-second shop check, approval slip, substitution card, freshness grouped review and deal-sense judgement aid.
- Household Pack preferences that the household can see, export, correct and delete.
- Weekly pilot learning: what helped, what was missed, what went to waste, and what to change.

### What would have to be true to revisit this

- Pilot families consistently ask for it, unprompted, after the basic check is working well.
- The household decision point stays explicit and separate: suggestion, approval, and any later step are never merged into one tap.
- Any price, stock or payment claim can be shown accurately at the moment it is made — or it is not made at all.

Until then, discovery and wallet stay off the roadmap, and pilot copy must not imply they are coming soon.

---

## 10. Archive Notes — Memory Experiments and PR #22

These notes record what is being set aside so the pilot stays focused. Archiving is not failure; it is how a small project protects a clear promise.

### Memory experiments — archive note

- **Status:** archived for the busy-families pilot. Not part of the pilot promise.
- **What was explored:** ways for Basket to remember household patterns over time and use them to make later lists feel more personal.
- **Why it is archived now:** the pilot first has to prove that a single weekly check helps, using only what the household chooses to share that week, plus a Household Pack they can see, export, correct and delete. Memory that a household cannot easily inspect would work against that trust.
- **What carries forward:** the Household Pack approach — saved preferences only with agreement, in plain readable form, deletable on request with confirmation.
- **What would reopen it:** pilot families asking for continuity the Household Pack cannot give, plus a clear way for a household to see, correct and delete anything remembered, explained in plain words before anything is saved.
- **Pilot copy rule:** do not promise that Basket “learns your family” or remembers beyond the Household Pack described in this document.

### PR #22 — archive note

- **Status:** archived / held out of the pilot. Not required for a family to use this pack, and not mentioned in family-facing copy.
- **What it represents:** earlier validation work that has not yet earned a place in the simple household promise.
- **Why it is archived now:** the pilot succeeds or fails on whether busy families find the check useful, calm and trustworthy in real weeks. Unfinished validation work must not be described as a finished safeguard.
- **What carries forward:** the habit behind it — check the list before the household decides, flag duplicates and likely waste, and keep the approval slip as the decision point.
- **What would reopen it:** a plain-English account of what it checks, what it does not check, and evidence from pilot use that it improves the list without adding burden or false confidence.
- **Pilot copy rule:** no technical detail, no internal references, and no claim that depends on this work. Families hear outcomes, not internals.

### Archive discipline

- Archived work stays findable for the project record, but out of pilot instructions, invites and listings.
- Nothing archived is described as live, tested with families, or coming soon.
- Reopening any archived item needs a household outcome it serves, stated in one plain sentence, before any building resumes.

---

## Pilot at a Glance

| Step | Time | Outcome |
|---|---|---|
| 60-second shop check | About a minute | Use-first, buy, do-not-buy and check lists |
| Approval slip | A few taps or ticks | A person in the household makes the final call |
| Substitution card | Seconds in the aisle | Sensible swaps without a long debate |
| Freshness grouped review | During the check or unpacking | Less quiet waste at the back of the fridge |
| Deal-sense one-pager | While deciding on an offer | Deals judged by use, not by signage |
| Weekly 1-minute report | One minute | Honest signal on whether Basket helps |
| Household Pack export/delete | On request | Preferences the household controls |

**Basket: add tested weekly-shop rules to the agent you already use. Plug in the rules. Keep the judgement.**

</details>
