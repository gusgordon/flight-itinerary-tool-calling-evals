// Shared by the casebook and the command-line scorer. No network or model calls.
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const own = (o, key) => Object.hasOwn(o, key)

export function parseLines(text) {
  const rows = []
  const ids = new Set()
  for (const [i, line] of text.split('\n').entries()) {
    if (!line.trim()) continue
    let row
    try {
      row = JSON.parse(line)
    } catch {
      throw new Error(`Line ${i + 1} is not valid JSON.`)
    }
    if (!object(row) || typeof row.id !== 'string' || !row.id.trim()) {
      throw new Error(`Line ${i + 1} needs a string id.`)
    }
    if (ids.has(row.id)) throw new Error(`Duplicate id on line ${i + 1}.`)
    ids.add(row.id)
    rows.push(row)
  }
  return rows
}

function canonical(call, schema) {
  const args = { ...call.arguments }
  if (!schema) return args
  for (const [key, field] of Object.entries(schema.properties)) {
    if (own(field, 'default') && args[key] === field.default) delete args[key]
    if (args[key] === 0 && ['carry_on_bags', 'checked_bags'].includes(key)) delete args[key]
    if (['airlines_include', 'airlines_exclude'].includes(key) && Array.isArray(args[key])) {
      args[key] = [...args[key]].sort()
    }
  }
  if (call.name !== 'search_flights') return args

  // Compare the effective route and stop cap on each leg, preserving leg order.
  if (!own(args, 'legs') && args.origin && args.destination && args.departure_date) {
    const { origin, destination, departure_date, return_date, departure_time_range, return_time_range } = args
    args.legs = [{ origin, destination, departure_date }]
    if (own(args, 'departure_time_range')) args.legs[0].departure_time_range = departure_time_range
    if (return_date) {
      args.legs.push({ origin: destination, destination: origin, departure_date: return_date })
      if (own(args, 'return_time_range')) args.legs[1].departure_time_range = return_time_range
      delete args.return_date
      delete args.return_time_range
    }
    for (const k of ['origin', 'destination', 'departure_date', 'departure_time_range']) delete args[k]
  }
  if (Array.isArray(args.legs)) {
    args.legs = args.legs.map(leg => {
      if (!object(leg)) return leg
      const result = { ...leg }
      const stops = leg.max_stops ?? args.max_stops
      if (stops === undefined) delete result.max_stops
      else result.max_stops = stops
      if (leg.departure_time_range === null) delete result.departure_time_range
      return result
    })
    delete args.max_stops
  }
  return args
}

function difference(expected, actual, path) {
  if (expected === actual) return ''
  if (Array.isArray(expected) && Array.isArray(actual)) {
    if (expected.length !== actual.length) return path + '.length'
  } else if (!object(expected) || !object(actual)) return path
  for (const key of new Set([...Object.keys(expected), ...Object.keys(actual)])) {
    const field = Array.isArray(expected) ? `${path}[${key}]` : `${path}.${key}`
    if (!own(actual, key) || !own(expected, key)) return field
    const mismatch = difference(expected[key], actual[key], field)
    if (mismatch) return mismatch
  }
  return ''
}

export function score(cases, predictions, tools) {
  const ids = new Set(cases.map(row => row.id))
  const byId = new Map()
  for (const [i, row] of predictions.entries()) {
    if (!ids.has(row.id)) throw new Error(`Unknown case id in prediction ${i + 1}.`)
    if (byId.has(row.id)) throw new Error(`Duplicate id in prediction ${i + 1}.`)
    if (typeof row.name !== 'string' || !object(row.arguments) || Object.keys(row).length !== 3) {
      throw new Error(`Expected id, name and an arguments object for ${row.id}.`)
    }
    byId.set(row.id, row)
  }
  const schemas = new Map(tools.map(tool => [tool.name, tool.inputSchema]))
  const pairs = new Map()
  let correct = 0
  let actions = 0
  const misses = []
  for (const { id, pair, expected } of cases) {
    const got = byId.get(id)
    const schema = schemas.get(expected.name)
    let issue = got ? 'name' : 'missing'
    if (got?.name === expected.name) {
      actions++
      issue = difference(canonical(expected, schema), canonical(got, schema), 'arguments')
    }
    if (issue) misses.push({ id, issue })
    else correct++
    pairs.set(pair, (pairs.get(pair) ?? true) && !issue)
  }
  const both = [...pairs.values()].filter(Boolean).length
  return { total: cases.length, submitted: byId.size, actions, correct, pairs: pairs.size, both, misses }
}
