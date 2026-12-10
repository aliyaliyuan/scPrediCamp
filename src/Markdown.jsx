// A small Markdown renderer for the docs shipped with the course: headings, paragraphs,
// lists, tables, code blocks, and inline `code`, **bold** and [links](url).
function inline(text, key = 0) {
  const out = []
  const re = /(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\))/g
  let last = 0, m
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index))
    const t = m[0]
    if (t[0] === '`') out.push(<code key={`${key}-${m.index}`}>{t.slice(1, -1)}</code>)
    else if (t[0] === '*') out.push(<strong key={`${key}-${m.index}`}>{inline(t.slice(2, -2), `${key}b`)}</strong>)
    else {
      const [, label, href] = /\[([^\]]+)\]\(([^)]+)\)/.exec(t)
      out.push(<a key={`${key}-${m.index}`} href={href} target="_blank" rel="noreferrer">{label}</a>)
    }
    last = m.index + t.length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

const cells = (row) => row.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim())

export default function Markdown({ source }) {
  const lines = source.replace(/\r/g, '').split('\n')
  const blocks = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) { i++; continue }
    const h = /^(#{1,3})\s+(.*)/.exec(line)
    if (h) {
      const Tag = `h${h[1].length}`
      blocks.push(<Tag key={i}>{inline(h[2], i)}</Tag>)
      i++; continue
    }
    if (line.startsWith('```')) {
      const body = []
      i++
      while (i < lines.length && !lines[i].startsWith('```')) body.push(lines[i++])
      i++
      blocks.push(<pre key={i} className="md-code">{body.join('\n')}</pre>)
      continue
    }
    if (line.trim().startsWith('|')) {
      const rows = []
      while (i < lines.length && lines[i].trim().startsWith('|')) rows.push(lines[i++])
      const head = cells(rows[0])
      const body = rows.slice(2).map(cells)
      blocks.push(
        <div key={i} className="tablewrap md-table">
          <table>
            <thead><tr>{head.map((c, k) => <th key={k} className="text">{inline(c, k)}</th>)}</tr></thead>
            <tbody>{body.map((r, k) => <tr key={k}>{r.map((c, j) => <td key={j} className="text">{inline(c, `${k}-${j}`)}</td>)}</tr>)}</tbody>
          </table>
        </div>,
      )
      continue
    }
    if (/^(-|\d+\.)\s/.test(line)) {
      const ordered = /^\d+\./.test(line)
      const items = []
      while (i < lines.length && /^(-|\d+\.)\s/.test(lines[i])) items.push(lines[i++].replace(/^(-|\d+\.)\s+/, ''))
      const List = ordered ? 'ol' : 'ul'
      blocks.push(<List key={i} className="steps">{items.map((t, k) => <li key={k}>{inline(t, k)}</li>)}</List>)
      continue
    }
    const para = []
    while (i < lines.length && lines[i].trim() && !/^(#|```|\||-\s|\d+\.\s)/.test(lines[i].trim())) para.push(lines[i++].trim())
    blocks.push(<p key={i}>{inline(para.join(' '), i)}</p>)
  }
  return <div className="md">{blocks}</div>
}
