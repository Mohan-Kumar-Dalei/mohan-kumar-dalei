// Reads public GitHub data for the user in config.json and saves it to data/github.json.
import fs from 'node:fs';

const token = process.env.GITHUB_TOKEN;
if (!token) {
  console.log('No GITHUB_TOKEN set, so nothing was fetched. Cards will use sample data.');
  process.exit(0);
}

const dir = new URL('./', import.meta.url);
const { username } = JSON.parse(fs.readFileSync(new URL('config.json', dir)));

async function gql(query, variables) {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.errors) throw new Error(`GitHub API ${res.status}: ${JSON.stringify(body.errors ?? body)}`);
  return body.data.user;
}

const user = await gql(
  `query($login: String!) {
    user(login: $login) {
      createdAt
      followers { totalCount }
      pullRequests { totalCount }
      issues { totalCount }
      contributionsCollection {
        contributionCalendar {
          totalContributions
          weeks { contributionDays { date contributionCount contributionLevel } }
        }
      }
    }
  }`,
  { login: username },
);

// Own public repos, 100 at a time.
const repos = [];
for (let after = null; ; ) {
  const { repositories } = await gql(
    `query($login: String!, $after: String) {
      user(login: $login) {
        repositories(first: 100, after: $after, ownerAffiliations: OWNER, privacy: PUBLIC) {
          pageInfo { hasNextPage endCursor }
          nodes {
            name isFork stargazerCount pushedAt
            languages(first: 20) { edges { size node { name } } }
          }
        }
      }
    }`,
    { login: username, after },
  );
  repos.push(...repositories.nodes);
  if (!repositories.pageInfo.hasNextPage) break;
  after = repositories.pageInfo.endCursor;
}

// contributionsCollection covers one year at most, so all-time commits are summed year by year.
let commits = 0;
const now = new Date();
for (let y = new Date(user.createdAt).getUTCFullYear(); y <= now.getUTCFullYear(); y++) {
  const { contributionsCollection } = await gql(
    `query($login: String!, $from: DateTime!, $to: DateTime!) {
      user(login: $login) { contributionsCollection(from: $from, to: $to) { totalCommitContributions } }
    }`,
    { login: username, from: `${y}-01-01T00:00:00Z`, to: `${y}-12-31T23:59:59Z` },
  );
  commits += contributionsCollection.totalCommitContributions;
}

const languages = {};
for (const repo of repos.filter((r) => !r.isFork)) {
  for (const { size, node } of repo.languages.edges) languages[node.name] = (languages[node.name] ?? 0) + size;
}

const LEVELS = ['NONE', 'FIRST_QUARTILE', 'SECOND_QUARTILE', 'THIRD_QUARTILE', 'FOURTH_QUARTILE'];
const calendar = user.contributionsCollection.contributionCalendar;
const data = {
  followers: user.followers.totalCount,
  totals: {
    commits,
    prs: user.pullRequests.totalCount,
    issues: user.issues.totalCount,
    stars: repos.reduce((n, r) => n + r.stargazerCount, 0),
    repos: repos.length,
  },
  languages,
  pushedAt: Object.fromEntries(repos.map((r) => [r.name, r.pushedAt])),
  year: {
    total: calendar.totalContributions,
    days: calendar.weeks.flatMap((w) =>
      w.contributionDays.map((d) => ({ date: d.date, count: d.contributionCount, level: LEVELS.indexOf(d.contributionLevel) })),
    ),
  },
};

fs.mkdirSync(new URL('data/', dir), { recursive: true });
fs.writeFileSync(new URL('data/github.json', dir), JSON.stringify(data, null, 1));
console.log(`Fetched ${username}:`, data.totals, `${data.year.total} contributions in the last year`);
