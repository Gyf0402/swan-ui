#!/usr/bin/env node
import { runCli } from '../src/cli.mjs'

const result = await runCli(process.argv.slice(2))
process.exitCode = result.exitCode
