#!/usr/bin/env node
if (!process.argv[2]) process.argv.push('mcp')
await import('../skills/family-shopping/scripts/basket.mjs')
