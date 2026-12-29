import { parseLines, score } from './score.mjs'
import { restExample } from './request.mjs'

const el = id => document.getElementById(id)
const make = (tag, text, cls) => {
  const node = document.createElement(tag)
  if (text) node.textContent = text
  if (cls) node.className = cls
  return node
}

function copyButton(text, label) {
  const btn = make('button', 'Copy', 'copy')
  btn.setAttribute('aria-label', 'Copy ' + label)
  btn.onclick = async () => {
    try {
      await navigator.clipboard.writeText(text)
      btn.textContent = 'Copied'
    } catch {
      btn.textContent = 'Select to copy'
    }
    setTimeout(() => { btn.textContent = 'Copy' }, 2000)
  }
  return btn
}

// Longest common subsequence of words. Mark only what distinguishes a pair.
function promptDiff(a, b) {
  const words = [a.split(' '), b.split(' ')]
  const clean = word => word.toLowerCase().replace(/[.,?!]$/, '')
  const [x, y] = words.map(row => row.map(clean))
  const lengths = Array.from({ length: x.length + 1 }, () => Array(y.length + 1).fill(0))
  for (let i = x.length - 1; i >= 0; --i) {
    for (let j = y.length - 1; j >= 0; --j) {
      lengths[i][j] = x[i] === y[j] ? lengths[i + 1][j + 1] + 1
        : Math.max(lengths[i + 1][j], lengths[i][j + 1])
    }
  }
  const shared = [new Set(), new Set()]
  for (let i = 0, j = 0; i < x.length && j < y.length;) {
    if (x[i] === y[j]) {
      shared[0].add(i++)
      shared[1].add(j++)
    } else if (lengths[i + 1][j] >= lengths[i][j + 1]) i++
    else j++
  }
  return words.map((row, k) => {
    const quote = make('blockquote')
    let group
    for (let i = 0; i < row.length; i++) {
      if (!group || shared[k].has(i) !== shared[k].has(i - 1)) {
        if (group) quote.append(' ')
        group = make(shared[k].has(i) ? 'span' : 'mark')
        quote.append(group)
      }
      if (group.textContent) group.append(' ')
      group.append(row[i])
    }
    return quote
  })
}

function jsonCode(text) {
  const pre = make('pre')
  const parts = text.split(/("(?:\\.|[^"\\])*"|\b(?:\d+|true|false|null)\b)/g)
  parts.forEach((part, i) => {
    if (i % 2 === 0) pre.append(part)
    else pre.append(make(parts[i + 1]?.startsWith(':') ? 'b' : part.startsWith('"') ? 'i' : 'em', part))
  })
  return pre
}

function card(row, prompt, rest, reveal) {
  const element = make('section', '', 'case')
  const question = make('div', '', 'question')
  const head = make('div', '', 'cardhead')
  const variant = make('span', '', 'variant')
  const letter = row.variant.toUpperCase()
  variant.append(make('b', letter), 'Traveler request')
  head.append(variant, copyButton(row.prompt, 'prompt ' + letter))
  question.append(head, prompt)
  element.append(question)
  if (!reveal) return element
  const request = restExample(row.expected)
  const code = JSON.stringify(rest && request ? request : row.expected, null, 2)
  const answer = make('div', '', 'answer')
  const bar = make('div', '', 'codebar')
  bar.append(!request ? 'Local decision' : rest ? 'REST request' : 'Expected call', copyButton(code, 'answer ' + letter))
  answer.append(bar, jsonCode(code))
  if (!request) answer.append(make('p', 'No tool call or HTTP request.'))
  if (rest && row.expected.arguments.max_results) {
    answer.append(make('p', 'Limit displayed results in the client to ' + row.expected.arguments.max_results + '.'))
  }
  element.append(answer)
  return element
}

function browser(cases) {
  const groups = [...new Set(cases.map(c => c.group))]
  const pairs = cases.filter(c => c.variant === 'a').map(a => {
    const b = cases.find(row => row.pair === a.pair && row.variant === 'b')
    return { a, b, text: [a.pair, a.title, a.rationale, a.prompt, b.prompt, JSON.stringify(a.expected), JSON.stringify(b.expected)].join(' ').toLowerCase() }
  })
  const refs = {
    Routing: ['MCP tool reference', 'mcp'],
    Calendars: ['Cheapest dates guide', 'cheapest-dates'],
    Filters: ['Search filters', 'search'],
    Itineraries: ['Multi-city search', 'search'],
    Handoff: ['Booking links guide', 'booking-links']
  }
  const query = el('query'), topic = el('topic'), menu = el('mobile-case'), list = el('pairs')
  for (const group of groups) topic.add(new Option(group, group))
  let filtered, current, useRest = false, reveal = true

  function show() {
    const pair = filtered[current]
    el('empty').hidden = !!pair
    el('detail').hidden = !pair
    menu.disabled = !pair
    if (!pair) return
    const { a, b } = pair
    el('title').textContent = a.title
    el('label').textContent = `Pair ${a.pair} / ${pairs.length}  ·  ${a.group}`
    el('prev').disabled = current === 0
    el('next').disabled = current >= filtered.length - 1
    el('rest').setAttribute('aria-pressed', useRest)
    el('mcp').setAttribute('aria-pressed', !useRest)
    el('reveal').textContent = reveal ? 'Hide answers' : 'Show answers'
    el('reveal').setAttribute('aria-pressed', reveal)
    el('why').hidden = !reveal
    el('blind').hidden = reveal
    const [first, second] = promptDiff(a.prompt, b.prompt)
    el('comparison').replaceChildren(card(a, first, useRest, reveal), card(b, second, useRest, reveal))
    el('explanation').textContent = a.rationale
    const [ref, path] = a.pair === '50' ? ['API error guide', 'errors'] : refs[a.group]
    el('reference').href = 'https://ignav.com/docs/' + path
    el('reference').textContent = ref + ' ↗'
    menu.value = a.pair
    for (const [i, link] of Array.from(list.children).entries()) link.setAttribute('aria-current', current === i)
    const selected = list.children[current]
    const top = selected.getBoundingClientRect().top - list.getBoundingClientRect().top
    if (top < 0) list.scrollTop += top
    else if (top + selected.offsetHeight > list.clientHeight) list.scrollTop += top + selected.offsetHeight - list.clientHeight
  }

  function choose(index) {
    if (!filtered[index]) return
    current = index
    history.replaceState(null, '', '#pair-' + filtered[index].a.pair)
    show()
  }

  function filter() {
    const search = query.value.toLowerCase().trim()
    filtered = pairs.filter(p => (!topic.value || topic.value === p.a.group) && p.text.includes(search))
    el('count').textContent = String(filtered.length)
    list.replaceChildren()
    menu.replaceChildren()
    filtered.forEach(({ a }, i) => {
      const link = make('a')
      link.href = '#pair-' + a.pair
      link.append(make('span', a.pair), a.title)
      link.onclick = event => {
        if (event.ctrlKey || event.metaKey || event.shiftKey) return
        event.preventDefault()
        choose(i)
      }
      list.append(link)
      menu.add(new Option(a.pair + ' · ' + a.title, a.pair))
    })
    current = 0
    list.scrollTop = 0
    show()
  }

  function jump() {
    const match = /^#pair-(\d{2})$/.exec(location.hash)
    if (!match) return
    const index = pairs.findIndex(p => p.a.pair === match[1])
    if (index < 0) return
    query.value = topic.value = ''
    filter()
    choose(index)
    el('casebook').scrollIntoView()
  }
  el('prev').onclick = () => choose(current - 1)
  el('next').onclick = () => choose(current + 1)
  el('clear').onclick = () => { query.value = topic.value = ''; filter(); query.focus() }
  el('rest').onclick = () => { useRest = true; show() }
  el('mcp').onclick = () => { useRest = false; show() }
  el('reveal').onclick = () => { reveal = !reveal; show() }
  query.oninput = topic.onchange = () => { filter(); history.replaceState(null, '', '#casebook') }
  menu.onchange = () => choose(menu.selectedIndex)
  window.addEventListener('hashchange', jump)
  el('casebook').hidden = false
  filter()
  jump()
}

function runner(cases, tools) {
  const input = el('input'), output = el('output'), file = el('file')
  function clear() {
    output.replaceChildren()
    el('reset').hidden = !input.value
  }
  function run() {
    clear()
    try {
      const predictions = parseLines(input.value)
      if (!predictions.length) throw new Error('Paste predictions, open a JSONL file, or try the sample first.')
      const result = score(cases, predictions, tools)
      const metrics = make('div', '', 'metrics')
      for (const [caption, value, total] of [['Action names',result.actions,result.total],['Full matches',result.correct,result.total],['Both in pair',result.both,result.pairs]]) {
        const box = make('div')
        box.append(make('b', value + ' / ' + total), caption)
        metrics.append(box)
      }
      output.append(metrics)
      output.append(make('p', `${result.submitted} predictions supplied. ${result.total - result.submitted} missing.`))
      if (!result.misses.length) return
      const errors = make('details')
      errors.append(make('summary', `Review ${result.misses.length} missed cases`))
      const list = make('div')
      list.id = 'errors'
      for (const { id, issue } of result.misses) {
        const link = make('a', id + ' · ' + issue)
        link.href = '#pair-' + id.slice(0,2)
        list.append(link)
      }
      errors.append(list)
      output.append(errors)
    } catch (error) {
      output.textContent = error.message
    }
  }
  input.oninput = clear
  el('reset').onclick = () => { input.value = ''; clear(); input.focus() }
  el('run').onclick = run
  el('load').onclick = () => file.click()
  file.onchange = async () => {
    const picked = file.files[0]
    if (!picked) return
    file.value = ''
    if (picked.size > 1000000) { output.textContent = 'Choose a JSONL file smaller than 1 MB.'; return }
    input.value = await picked.text()
    run()
  }
  el('sample').onclick = () => {
    const sample = cases.slice(0, 4).map(({ id, expected }) => structuredClone({ id, ...expected }))
    delete sample[1].arguments.max_stops
    input.value = sample.map(row => JSON.stringify(row)).join('\n')
    run()
    output.prepend(make('p', 'Demo only. Four predictions with one deliberate mistake in 01b.'))
  }
  for (const id of ['run', 'load', 'sample']) el(id).disabled = false
}

async function start() {
  el('loading').hidden = false
  const [rows, definitions] = await Promise.all([fetch('cases.jsonl'), fetch('tools.json')])
  if (!rows.ok || !definitions.ok) throw new Error('Unavailable files')
  const cases = parseLines(await rows.text())
  const tools = await definitions.json()
  el('loading').hidden = true
  browser(cases)
  runner(cases, tools)
  if (['#score', '#method', '#casebook'].includes(location.hash)) el(location.hash.slice(1)).scrollIntoView()
}
start().catch(() => {
  el('loading').hidden = false
  el('loading').textContent = 'Could not load the examples. Reload, or download the JSONL and use the command line.'
})
