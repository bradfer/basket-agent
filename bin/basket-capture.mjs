#!/usr/bin/env node
import { capture } from '../skills/family-shopping/scripts/capture.mjs'
try {
  const parts = []
  let bytes = 0
  for await (const part of process.stdin) {
    if ((bytes += part.length) > 10485760) throw Error('invalid_size')
    parts.push(part)
  }
  const draft = capture(Buffer.concat(parts))
  console.log(JSON.stringify(draft))
  if (draft.status === 'blocked') process.exitCode = 3
} catch (error) {
  const reason = [
    'invalid_size',
    'page_limit',
    'missing_document_tool',
    'unsupported_format',
  ].includes(error.message)
    ? error.message
    : 'document_failed'
  console.error(JSON.stringify({ status: 'rejected', reason, may_pay: false }))
  process.exitCode = 2
}
