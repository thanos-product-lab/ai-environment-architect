import { z } from "zod";
import {
  alias,
  flatTarget,
  heldBack,
  FIELD_LIMITS as L,
  LIMITED,
  type Limits,
  localKey,
  recommendation,
  recommendationBody,
  SHAPE,
  target,
} from "./common.js";

// `regenerate_recommendations` (IMPL §3.3.6). An affected set larger than the `actions` ceiling
// is split into several calls by code.
//
// 1.2.0 sends each action and each target as one object, without unions: the API refused 1.1.0's
// unions as too large a grammar (kutt run ses_4c7e4dc7). The combinations 1.1.0's unions
// enforced during generation are checked after parsing, by `COMBINATIONS` (REGEN-003, REGEN-004),
// and an item that passes them is read in 1.1.0's form, `DECODED`.

export const REGENERATE_SCHEMA_VERSION = "regenerate_recommendations/1.2.0";

export const REGENERATE_COLLECTION_LIMITS = { actions: 30, additions: 5, heldBack: 10 } as const;

/** A recommendation body with its target as one object. */
const flatBody = (l: Limits) =>
  z.strictObject({ ...recommendationBody(l).shape, target: flatTarget(l) });

/** Keep, revise or drop; a `revise` gives its revision (REGEN-003). */
export const action = (l: Limits) =>
  z.strictObject({
    target: alias(l),
    action: z.enum(["keep", "revise", "drop"]),
    reason: l.text(L.reason),
    revision: flatBody(l).optional(),
  });

const addition = (l: Limits) => z.strictObject({ key: localKey("r"), ...flatBody(l).shape });

const items = (l: Limits) => ({
  actions: action(l),
  additions: addition(l),
  heldBack: heldBack(l),
});

const response = (l: Limits) => {
  const item = items(l);
  const max = REGENERATE_COLLECTION_LIMITS;
  return z.strictObject({
    actions: z.array(item.actions).max(max.actions),
    additions: z.array(item.additions).max(max.additions),
    heldBack: z.array(item.heldBack).max(max.heldBack),
  });
};

/** The combinations checked after parsing: a revision only with `revise`, and target fields. */
export const COMBINATIONS = {
  /** REGEN-003: a `revise` has a revision; a `keep` or `drop` has none. */
  action: z.union([
    z.looseObject({ action: z.enum(["keep", "drop"]), revision: z.never().optional() }),
    z.looseObject({ action: z.literal("revise"), revision: z.looseObject({}) }),
  ]),
  /** REGEN-004: each kind's fields, exactly, as `target` has them. */
  target: target(SHAPE),
};

/** 1.1.0's form, which an item that passes `COMBINATIONS` is read in. */
export const DECODED = {
  action: z.union([
    z.strictObject({
      target: alias(SHAPE),
      action: z.enum(["keep", "drop"]),
      reason: SHAPE.text(L.reason),
    }),
    z.strictObject({
      target: alias(SHAPE),
      action: z.literal("revise"),
      reason: SHAPE.text(L.reason),
      revision: recommendationBody(SHAPE),
    }),
  ]),
  addition: recommendation(SHAPE),
};

export const regenerateRecommendations = {
  version: REGENERATE_SCHEMA_VERSION,
  response: response(SHAPE),
  limited: response(LIMITED),
  items: items(LIMITED),
};
