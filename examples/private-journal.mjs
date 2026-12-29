// Reference only. Use a private directory outside the repository, one new file per run.
import { openSync, closeSync, fsyncSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { auditedHousehold } from '../skills/family-shopping/scripts/core.mjs'

export function openPilot(directory, policy, roles) {
  const runId = randomUUID()
  const file = join(directory, runId + '.jsonl')
  const fd = openSync(file, 'wx', 0o600)
  let closed = false
  function close() {
    if (!closed) {
      closed = true
      closeSync(fd)
    }
  }
  try {
    const room = auditedHousehold(policy, roles, {
      runId,
      append(event) {
        if (closed) return false
        writeFileSync(fd, JSON.stringify(event) + '\n')
        fsyncSync(fd)
        return true
      },
    })
    return { file, room, close }
  } catch (error) {
    close()
    throw error
  }
}
