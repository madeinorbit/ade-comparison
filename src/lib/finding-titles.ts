// User-facing topics for the stable questions in the public research rubric.
// Keep claim IDs for URLs and corrections, even if a title changes.
const topics: Record<string, string[]> = {
  ACC: ['Apps and device access', 'Agents and model providers', 'Accounts and subscriptions', 'Getting started', 'Command line and API', 'Plugins and integrations', 'How the apps are built'],
  PLAN: ['Creating and importing tasks', 'Plans and acceptance criteria', 'Dependencies and subtasks', 'Project instructions and memory', 'Code search and context', 'Issue tracking', 'How agents update tasks', 'Requirements and revisions'],
  COORD: ['Parallel work', 'Task assignment', 'Agent roles and delegation', 'Schedules and events', 'Pausing and steering agents', 'Tracking multiple agents', 'Configuring agents'],
  RUN: ['Where agents run', 'Workspace isolation', 'Disconnects and recovery', 'Development environments', 'Run limits', 'Logs and activity', 'Usage and costs', 'Queues and capacity'],
  TEAM: ['Collaboration', 'Roles and access', 'Permissions and approvals', 'Audit history', 'Reviewing team changes', 'Taking over a session'],
  SHIP: ['Reviewing changes', 'Tests and checks', 'Git and pull requests', 'Approvals and deployment', 'Changes linked to tasks', 'Review queues'],
  OWN: ['Licensing', 'Self-hosting', 'Data use and telemetry', 'Pricing and billing', 'Team costs', 'Availability and support', 'Security certifications', 'Free plans and trials', 'Usage limits and overages'],
}
export function findingTitle(id: string) {
  const [, group, number] = /:([A-Z]+)-(\d+)$/.exec(id) || []
  return topics[group]?.[Number(number) - 1] || 'Additional findings'
}
