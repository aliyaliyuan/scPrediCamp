import Markdown from './Markdown.jsx'
import source from '../docs/verification.md?raw'

export const VERIFICATION_GITHUB = 'https://github.com/aliyaliyuan/scPrediCamp/blob/main/docs/verification.md'

export default function Verification() {
  return (
    <main className="wrap lesson">
      <p className="crumbs">Course notes</p>
      <article className="article">
        <Markdown source={source} />
        <p className="fine">
          This page is <code>docs/verification.md</code> in the course repository.{' '}
          <a href={VERIFICATION_GITHUB} target="_blank" rel="noreferrer">View it on GitHub</a>.
        </p>
      </article>
      <div className="nav">
        <a className="pill ghost small" href="#course">Back to all lessons</a>
      </div>
    </main>
  )
}
