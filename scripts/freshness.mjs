import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

export function stale(runs, time = Date.now()) {
  const done = runs.filter(r => r.status === 'completed')
  const last = done.find(r => r.conclusion === 'success')
  const recent = Date.parse(last?.updated_at)
  return !Number.isFinite(recent) || time - recent > 165 * 60_000 ||
    (done.length > 1 && done.slice(0, 2).every(r => r.conclusion !== 'success'))
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const path = 'repos/PeakProxy/proxy-list'
  const gh = (...args) => execFileSync('gh', args, { encoding: 'utf8' })
  const get = suffix => JSON.parse(gh('api', path + suffix))
  const { workflow_runs: runs } = get('/actions/workflows/refresh.yml/runs?branch=main&per_page=20')
  const title = 'Hourly proxy list refresh needs attention'
  const issues = get('/issues?state=open&creator=github-actions%5Bbot%5D&per_page=100')
  const issue = issues.find(i => !i.pull_request && i.title === title)
  if (stale(runs)) {
    if (!issue) gh('api', path + '/issues', '-f', 'title=' + title, '-f',
      'body=Two refreshes failed or no successful validation was recorded in 165 minutes. Check the [workflow history](https://github.com/PeakProxy/proxy-list/actions/workflows/refresh.yml) and the website sync time before retrying.')
    console.error('Refresh overdue or repeatedly failing.')
    process.exitCode = 1
  } else {
    if (issue) gh('api', path + '/issues/' + issue.number, '-X', 'PATCH', '-f', 'state=closed')
    console.log('Recent validated publication confirmed.')
  }
}
