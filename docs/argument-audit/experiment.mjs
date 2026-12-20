import { score } from '../score.mjs'

// Filter object members only. Dropping array elements could change the route.
const rules = {
  falsy: Boolean,
  shallow: Boolean,
  zero: value => value !== 0,
  false: value => value !== false,
  preserve: () => true
}

export function audit(cases, tools, rule) {
  const changed = []
  const predictions = cases.map(({ id, expected }) => {
    function visit(input, path = '') {
      if (Array.isArray(input)) return input.map((item, i) => visit(item, path + '[' + i + ']'))
      if (input === null || typeof input !== 'object') return input
      const out = {}
      for (const [key, value] of Object.entries(input)) {
        const field = path ? path + '.' + key : key
        if (rules[rule](value)) out[key] = rule === 'shallow' ? value : visit(value, field)
        else changed.push({ id, field, value })
      }
      return out
    }
    return { id, name: expected.name, arguments: visit(expected.arguments) }
  })
  const { total, actions, correct, pairs, both, misses } = score(cases, predictions, tools)
  const failed = new Set(misses.map(m => m.id))
  return {
    total, actions, correct, pairs, both,
    modified: new Set(changed.map(m => m.id)).size,
    dropped: changed.map(m => ({ ...m, passed: !failed.has(m.id) }))
  }
}
