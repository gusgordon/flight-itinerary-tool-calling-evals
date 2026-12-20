const el = id => document.getElementById(id)
const filters = [
  ['All calls', () => true],
  ['Helper fits', r => r.sent],
  ['Missing fields', r => r.unsupported],
  ['Shorter list', r => r.shown],
  ['Airport lookup', r => r.expected.name === 'search_airports'],
  ['Fare calendar', r => r.expected.name === 'search_cheapest_dates'],
  ['Flight search', r => r.expected.name === 'search_flights'],
  ['Booking links', r => r.expected.name === 'get_booking_links']
]

function explorer(cases, results) {
  const byId = new Map(cases.map(c => [c.id, c]))
  const rows = results.map(record => ({ ...byId.get(record.id), ...record }))
  const choice = el('choice')
  const filter = el('filter')
  let list

  function show(index, link = true) {
    choice.selectedIndex = index
    const row = list[index]
    el('prompt').textContent = row.prompt
    el('pair').href = '../#pair-' + row.pair
    el('tool').textContent = row.expected.name
    el('call').textContent = JSON.stringify(row.expected.arguments, null, 2)
    el('output-title').textContent = row.unsupported ? 'Unsupported fields' : 'Python helper · ' +
      (row.expected.name === 'search_airports' ? 'query' : 'body')
    el('output').textContent = row.unsupported ? row.unsupported.join('\n') : JSON.stringify(row.sent, null, 2)
    el('status').classList.toggle('unsupported', Boolean(row.unsupported))
    el('status').textContent = row.unsupported
      ? 'Use MCP to preserve every field. The replay stopped before sending the helper request.'
      : row.shown ? 'Both inputs fit. The helper displayed 5 of 12 sample flights. MCP defaults to a limit of 10.'
        : 'Both inputs fit. The captured helper request includes all supplied values.'
    el('position').textContent = (index + 1) + ' / ' + list.length
    el('prev').disabled = index === 0
    el('next').disabled = index === list.length - 1
    if (link) history.replaceState(null, '', '#case-' + row.id)
  }

  function update(id, link) {
    list = rows.filter(filters[filter.selectedIndex][1])
    choice.replaceChildren(...list.map(r => new Option(r.id + ' · ' + r.title, r.id)))
    show(Math.max(0, list.findIndex(r => r.id === id)), link)
  }

  for (const [title, match] of filters) filter.add(new Option(title + ' (' + rows.filter(match).length + ')'))
  filter.onchange = () => update(choice.value)
  choice.onchange = () => show(choice.selectedIndex)
  el('prev').onclick = () => show(choice.selectedIndex - 1)
  el('next').onclick = () => show(choice.selectedIndex + 1)
  const initial = location.hash.match(/^#case-(\d{2}[ab])$/)
  update(initial?.[1] || '21a', false)
  document.querySelector('.lab').hidden = false
  el('fallback').hidden = true
  if (initial) el('inspect-call').scrollIntoView()
}

const [cases, results] = await Promise.all([
  fetch('../cases.jsonl').then(r => r.text()),
  fetch('results.json').then(r => r.json())
])
explorer(cases.trim().split('\n').map(line => JSON.parse(line)), results)
