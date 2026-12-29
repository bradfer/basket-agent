import { readFileSync } from 'node:fs'
export { policyStaples, proposeLearning, reviewLearning } from './learning.mjs'
export { createTracer } from './trace.mjs'
export { approvalTimeline } from './timeline.mjs'
export { run } from './tools.mjs'
export function moduleMenu() {
  return JSON.parse(readFileSync(new URL('../modules.json', import.meta.url), 'utf8'))
}
