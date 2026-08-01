const ENDPOINTS = [
  { path: '/api/stats', desc: 'Total stars, all-time commits, PRs, issues, repos contributed to + rank. Params: username, theme, hide.' },
  { path: '/api/top-langs', desc: 'Top languages by bytes of code. Params: username, theme, langs_count, hide.' },
  { path: '/api/streak', desc: 'Current streak, longest streak, total contributions. Params: username, theme.' },
  { path: '/api/activity-graph', desc: 'Area chart of daily contributions. Params: username, theme, days.' },
  { path: '/api/trophy', desc: 'Tiered achievement trophies (Bronze → Secret). Params: username, theme, column.' },
  { path: '/api/snake', desc: 'Animated contribution-grid snake. Params: username, theme, speed.' },
];

// Controls which username the demo links on this page point to.
// Set NEXT_PUBLIC_DEMO_USERNAME in your env to demo the real profile owner.
const DEMO_USER = process.env.NEXT_PUBLIC_DEMO_USERNAME || 'your-github-username';

export default function Home() {
  return (
    <main>
      <h1>GitHub Stats SVG</h1>
      <p>
        Self-hosted GitHub profile statistics served as dynamically generated SVG images. Drop-in
        replacement for third-party badge services such as{' '}
        <code>github-readme-stats</code>, <code>github-profile-trophy</code>, <code>snk</code> and{' '}
        <code>streak-stats</code> — no external service involved.
      </p>
      <p>
        Set the <code>GITHUB_TOKEN</code> environment variable (see <code>.env.example</code>) and
        call any endpoint below with a <code>?username=</code> query param.
      </p>

      <h2>Endpoints</h2>
      <ul>
        {ENDPOINTS.map((e) => (
          <li key={e.path}>
            <a href={`${e.path}?username=${DEMO_USER}&theme=dark`}>
              <code>{e.path}</code>
            </a>{' '}
            — {e.desc}
          </li>
        ))}
      </ul>

      <h2>Themes</h2>
      <p>
        Every endpoint accepts <code>?theme=dark</code> (GitHub dark, the default) or{' '}
        <code>?theme=light</code>.
      </p>
    </main>
  );
}
