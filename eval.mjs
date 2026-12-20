import { readFileSync } from 'node:fs'
import { restExample } from './docs/request.mjs'
import { parseLines, score } from './docs/score.mjs'

const load = name => readFileSync(new URL('./docs/' + name, import.meta.url), 'utf8')
const cases = parseLines(load('cases.jsonl'))
const [command, input] = process.argv.slice(2)

if (command === 'prompts' && !input) {
  for (const { id, prompt } of cases) console.log(JSON.stringify({ id, prompt }))
} else if (command === 'rest' && !input) {
  for (const { id, expected } of cases) console.log(JSON.stringify({ id, request: restExample(expected) }))
} else if (command === 'score' && input) {
  try {
    const predictions = parseLines(readFileSync(input === '-' ? 0 : input, 'utf8'))
    console.log(JSON.stringify(score(cases, predictions, JSON.parse(load('tools.json'))), null, 2))
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
} else {
  console.error('Usage: node eval.mjs prompts | node eval.mjs rest | node eval.mjs score <predictions.jsonl or ->')
  process.exitCode = 1
}
