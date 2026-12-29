// Fictional, single-process scenario only. Never register these functions as tools.
// Actors and the clock stand in for authenticated host context, not model input.
import { isDeepStrictEqual as same } from 'node:util'
import { planShop } from '../skills/family-shopping/scripts/core.mjs'
import { demo } from '../skills/family-shopping/scripts/demo.mjs'

export function walletTrial(start) {
  const { policy, quotes } = demo(start)
  const cart = planShop({ policy, quotes }, start).recommendation
  const grant = {
    agent: 'agent-a',
    household: policy.household,
    revision: policy.revision,
    purpose: 'plan_my_shop',
    until: start + 60000,
  }
  const shared = {
    capability: 'basket.plan_my_shop',
    limit: policy.limit,
    currency: policy.currency,
    method: policy.method,
    usual: policy.usual,
  }
  const personal = { owner: 'member', preference: 'lower-total-sugars' }
  const instruments = { loyalty: 'private-loyalty-ref', payment: 'private-provider-ref' }
  const labels = [
    { sku: 'usual', per100: 12 },
    { sku: 'other', per100: 8 },
  ]
  const audit = []
  let active = true,
    choice = null,
    decision = null,
    agreement = false,
    last = start
  function check(ok) {
    if (!ok) throw Error('denied')
  }
  function operation(name, at, fn) {
    check(Number.isSafeInteger(at) && at >= last)
    last = at
    let outcome = 'denied'
    try {
      check(active && at < grant.until)
      const result = fn()
      outcome = 'accepted'
      return { ...result, simulation: true, may_pay: false }
    } finally {
      audit.push({ id: audit.length + 1, operation: name, at, outcome })
    }
  }
  const authorised = (ctx) =>
    check(
      ctx?.agent === grant.agent &&
        ctx.household === grant.household &&
        ctx.revision === grant.revision &&
        ctx.purpose === grant.purpose,
    )
  return {
    // Only the explicit projection crosses the wallet boundary.
    project(ctx, at) {
      return operation('project', at, () => {
        authorised(ctx)
        return choice && at < choice.until ? { ...shared, selected: choice.sku } : { ...shared }
      })
    },
    // Private UI. Fixed options prevent an agent probing a person's preferences.
    localComparison(person, at) {
      return operation('local', at, () => {
        check(person === personal.owner && personal.preference === 'lower-total-sugars')
        return { suggestion: labels[1].per100 < labels[0].per100 ? labels[1].sku : labels[0].sku }
      })
    },
    shareChoice(person, ctx, sku, at) {
      return operation('consent', at, () => {
        check(person === personal.owner)
        if (sku === null) {
          choice = null
          return {}
        }
        authorised(ctx)
        check(labels.some((x) => x.sku === sku))
        choice = { sku, until: at + 10000 }
        return {}
      })
    },
    // The selected option is advisory. A product change needs a new quote and trial.
    agree(person, exact, at) {
      return operation('agree', at, () => {
        check(person === 'owner' && same(exact, cart))
        agreement = true
        return {}
      })
    },
    approve(person, exact, at) {
      return operation('approve', at, () => {
        check(agreement && person === 'payer' && !decision && same(exact, cart))
        decision = {
          cart: structuredClone(exact),
          ref: instruments.payment,
          until: at + 15000,
          used: false,
        }
        return {}
      })
    },
    checkOnce(person, actual, at) {
      return operation('review', at, () => {
        check(person === 'payer' && decision && !decision.used)
        decision.used = true
        check(at < decision.until && at < cart.expires && same(actual, decision.cart))
        return { matched: true }
      })
    },
    revoke(person, at) {
      return operation('revoke', at, () => {
        check(person === 'owner' || person === 'payer')
        active = false
        choice = null
        decision = null
        return {}
      })
    },
    history: () => structuredClone(audit),
  }
}
