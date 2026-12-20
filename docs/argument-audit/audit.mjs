import { parseLines } from '../score.mjs'
import { audit } from './experiment.mjs'

const el = id => document.getElementById(id)
const make = (tag, text) => Object.assign(document.createElement(tag), { textContent: text })

async function start() {
  const [rows, tools] = await Promise.all([
    fetch('../cases.jsonl').then(r => r.text()),
    fetch('../tools.json').then(r => r.json())
  ])
  const cases = parseLines(rows)
  const groups = [...new Set(cases.map(c => c.group))]
  const choose = el('case')
  const rule = el('rule')
  function render() {
    const results = audit(cases, tools, rule.value)
    const changes = new Map(results.dropped.map(d => [d.id, d]))
    el('summary').textContent = results.correct + ' of 100 complete matches · ' + results.both + ' of 50 pairs passed'
    const labels = []
    el('grid').replaceChildren(...groups.map(group => {
      const line = make('div', '')
      const strip = make('div', '')
      const rows = cases.filter(c => c.group === group)
      let misses = 0
      for (const row of rows) {
        const lost = changes.get(row.id)
        const mark = make('i', '')
        if (lost) {
          mark.className = lost.passed ? 'default' : 'miss'
          if (!lost.passed) misses++
        }
        mark.title = row.id + ' · ' + (lost ? 'Dropped ' + lost.field : 'Intact')
        strip.append(mark)
      }
      line.append(make('span', group), strip, make('b', (rows.length - misses) + '/' + rows.length))
      labels.push(group + ' ' + (rows.length - misses) + ' of ' + rows.length + ' matches')
      return line
    }))
    el('grid').setAttribute('aria-label', labels.join(', '))
    el('inspect').hidden = !changes.size
    const preferred = [choose.value, '35b', '11b', '43b'].find(id => changes.has(id))
    choose.replaceChildren(...cases.filter(c => changes.has(c.id)).map(c => new Option(c.id + ' · ' + c.title, c.id)))
    if (preferred) choose.value = preferred
    choose.onchange = () => {
      const row = cases.find(c => c.id === choose.value)
      const removed = changes.get(row.id)
      el('question').textContent = '“' + row.prompt + '”'
      el('lost').textContent = 'Removed   ' + removed.field + ' = ' + removed.value
      el('outcome').textContent = removed.passed ? 'Passed · same as default' : 'Failed · missing field'
      el('pair').href = '../#pair-' + row.pair
    }
    if (changes.size) choose.onchange()
  }
  rule.onchange = render
  render()
  document.querySelector('.lab').hidden = false
  el('static-note').hidden = true
}

start().catch(() => {
  el('static-note').textContent = 'The examples could not load. The table below contains all five results.'
})
