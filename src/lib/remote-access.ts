import type { Product, Source } from './types.ts'

// Each short explanation describes one documented setup. It has no effect on
// filtering. Drop the explanation when its supporting sources leave the page.
const setups: Record<string, { summary: string; evidence: string[] }> = {
  podium: {
    summary: 'The download page offers phone access, but the guide calls that same mobile site unsupported. Your own VPS can keep working with your laptop closed.',
    evidence: ['p541-download', 'p541-availability', 'rw26-phone-route'],
  },
  monocode: {
    summary: 'Remote tasks can continue, but your paired desktop must stay awake for phone control. Permission approvals happen on the desktop.',
    evidence: ['mono-mobile', 'mono-remote'],
  },
  conductor: {
    summary: 'On iPhone, experimental local control needs an awake, online Mac running Conductor. On Pro, Teams or Enterprise, you can chat with agents and merge pull requests in Cloud workspaces.',
    evidence: ['remote-20261214-remote', 'remote-20261214-ios-release', 'remote-20261214-cloud-faq'],
  },
  superplane: {
    summary: 'You can run SuperPlane on a Linux VM and review tasks in a phone browser. Approve marks a task complete. It doesn’t grant tool permissions or merge a pull request.',
    evidence: ['remote-20261214-vm', 'remote-20261214-r-mobileshell', 'remote-20261214-r-mobiledetail', 'remote-20261214-r-review'],
  },
  opencode: {
    summary: 'Point the phone app at a compatible server. If you run that server on your laptop, the laptop needs to stay awake.',
    evidence: ['oc-appstore', 'oc-android-server', 'oc-cli-pinned'],
  },
  happy: {
    summary: 'Pair your phone with Happy Agent on a separate Linux server or VPS. You can then close your laptop and keep working from your phone.',
    evidence: ['happy-e02', 'happy-e04'],
  },
  hapi: {
    summary: 'Moving just the Hub to a VPS leaves your laptop running the agent. To close it, start the task on a separate machine with an awake Runner.',
    evidence: ['hapi-e05', 'hapi-e06', 'hapi-e08', 'hapi-e10'],
  },
  paseo: {
    summary: 'Your phone connects to the machine running Paseo. To close your laptop, run Paseo on a separate host such as a VPS.',
    evidence: ['p-why', 'p-security', 'p-connectivity'],
  },
  superset: {
    summary: 'Paradev’s iPhone and Android apps require Pro or higher. Connect to your own Linux server, or use a Cloud workspace on Team or Ultra to keep working with your laptop closed.',
    evidence: ['561-mobile', '561-byoc', '561-cloud'],
  },
  superconductor: {
    summary: 'Use the iPhone app or install the web app on Android. Cloud agents keep working when you close your laptop. An idle workspace can pause, keeping files but stopping running processes.',
    evidence: ['561-mobile', '561-migrate', '561-lifecycle'],
  },
  'claude-code': {
    summary: 'From the Claude app, start a cloud task if you plan to close your laptop. Remote Control connects to a running Claude Code session, so its host must stay awake.',
    evidence: ['ade559-cc-mobile', 'ade559-cc-remote', 'ade559-cc-web'],
  },
  codex: {
    summary: 'When you pair your phone with the desktop app, the desktop must stay awake even if the code runs over SSH. Codex Cloud tasks can continue while your computer sleeps.',
    evidence: ['ade559-cx-remote', 'ade559-cx-cloud'],
  },
  cloudcli: {
    summary: 'Use Safari on iPhone or Chrome on Android to reach a server you host. Paid CloudCLI Cloud environments run the agent for you, so you can close your laptop.',
    evidence: ['c-mobile-doc', 'c-environments', 'c-home'],
  },
  'vibe-kanban': {
    summary: 'Pair your phone browser through a self-hosted server and relay. The agent runs on the paired machine, so that machine needs to stay awake.',
    evidence: ['dec14-remote-doc', 'dec14-host-execution'],
  },
  ona: {
    summary: 'Enterprise Automations can run in your AWS or Google Cloud network with your laptop off. You can review the results from a phone or iPad.',
    evidence: ['ona-dec14-automation-phone'],
  },
  replit: {
    summary: 'Missions can run in the cloud with your laptop closed. Queued messages in the Project Editor only send automatically while a desktop or mobile editor stays connected.',
    evidence: ['replit-dec14-missions-laptop-off', 'replit-dec14-connected-queue'],
  },
}

export function remoteAccess(product: Product): { summary: string; sources: Source[] } | undefined {
  const setup = setups[product.id]
  if (!setup?.evidence.length) return
  const sources: Source[] = []
  for (const id of setup.evidence) {
    const source = product.sources?.find(item => item.id === `${product.id}:${id}`)
    if (!source) return
    sources.push(source)
  }
  return { summary: setup.summary, sources }
}
