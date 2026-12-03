/** Text with every case-insensitive occurrence of `term` wrapped in <mark>. */
export function Marked({ text, term }: { text: string; term: string }) {
  if (!term) return <>{text}</>
  const lower = text.toLowerCase()
  const out: (string | React.JSX.Element)[] = []
  let from = 0
  for (let at = lower.indexOf(term); at !== -1; at = lower.indexOf(term, from)) {
    if (at > from) out.push(text.slice(from, at))
    out.push(<mark key={at}>{text.slice(at, at + term.length)}</mark>)
    from = at + term.length
  }
  if (from < text.length) out.push(text.slice(from))
  return <>{out}</>
}
