/**
 * Project content. Rule (borrowed from ChatConnect's I15): no claim without shipped
 * code or a recorded measurement. Planned work goes in `next`, never in `shipped`.
 */
export type ProjectStatus = 'live' | 'in-progress' | 'shipped';

export interface Link {
  label: string;
  href: string;
}

export interface Decision {
  title: string;
  why: string;
}

export interface Project {
  slug: string;
  name: string;
  status: ProjectStatus;
  statusNote: string;
  summary: string;
  problem: string;
  shipped: readonly string[];
  decisions: readonly Decision[];
  next?: readonly string[];
  stack: readonly string[];
  links: readonly Link[];
  featured?: boolean;
}

export const projects: readonly Project[] = [
  {
    slug: 'chatconnect',
    name: 'ChatConnect',
    status: 'in-progress',
    statusNote: 'Phase 3 of a phased build · 185 tests green in CI',
    featured: true,
    summary:
      'A real-time chat platform built as Spring Boot microservices, designed so that no message is lost, duplicated or reordered under retries, reconnects or a killed node.',
    problem:
      'Chat looks simple until the network misbehaves: clients retry, sockets reconnect, Kafka and Redis can reorder, and clocks skew. ChatConnect treats ordering and delivery correctness as the top quality attribute and enforces it in the database, not in hope.',
    shipped: [
      'Spring Cloud Gateway with per-route timeouts, first JWT check and RFC 7807 error bodies at the edge',
      'Auth service: RS256 access tokens published via JWKS, opaque refresh tokens with single-use rotation in a hardened cookie, login throttling',
      'JWT re-validated and RBAC enforced at every service, not only the gateway (no confused-deputy bypass)',
      'Database per service on PostgreSQL 16 with Flyway; chat schema where a per-conversation, gapless sequence number is enforced by triggers',
      'Idempotent sends: unique (conversation, sender, clientMsgId) so a retry replays the original message instead of creating a duplicate',
      'GitHub Actions merge gate with gitleaks; Testcontainers integration tests; 13 architecture decision records',
    ],
    decisions: [
      {
        title: 'Server-assigned sequence is the only ordering truth',
        why: 'Timestamps skew and brokers reorder. A gapless seq assigned inside the write transaction gives every client one order to converge on.',
      },
      {
        title: 'At-least-once everywhere, idempotent consumers',
        why: 'Duplicates are guaranteed by design, so every consumer dedupes by natural key. I say "effectively-once via idempotency", never "Kafka exactly-once" for DB writes.',
      },
      {
        title: 'Transactional outbox for every DB → Kafka publish',
        why: 'Dual writes lose or invent events. The outbox row commits with the data and carries the traceparent so traces survive the hop.',
      },
      {
        title: 'No 2PC; consistency via events and compensation',
        why: 'Distributed transactions trade availability for a guarantee a chat product does not need.',
      },
    ],
    next: [
      'Conversations and membership APIs, then WebSocket delivery with resume-from-seq',
      'Kafka event backbone with outbox relay; gRPC between services',
      'Redis presence, Elasticsearch search, React + Vite + TypeScript client',
      'Prometheus, Grafana and Jaeger; load tests with recorded p95 latencies',
    ],
    stack: ['Java 17', 'Spring Boot 3.5', 'Spring Cloud Gateway', 'Spring Security', 'PostgreSQL 16', 'Flyway', 'Testcontainers', 'Docker Compose', 'GitHub Actions'],
    links: [
      { label: 'Source', href: 'https://github.com/shailendrabhosale/Chat-Connect' },
      { label: 'Architecture', href: 'https://github.com/shailendrabhosale/Chat-Connect/blob/main/docs/architecture.md' },
      { label: 'Decision records', href: 'https://github.com/shailendrabhosale/Chat-Connect/tree/main/docs/adr' },
    ],
  },
  {
    slug: 'pritam-tours',
    name: 'Pritam Tours and Travels',
    status: 'live',
    statusNote: 'Live in production since Dec 2026',
    summary:
      'Production website for a travel business: a static Astro front end, a hardened PHP enquiry endpoint with a MySQL lead log, and a WhatsApp hand-off, shipped on budget shared hosting with no SSH.',
    problem:
      'The owner needed enquiries that never get lost on a cheap shared host with no Node runtime and no shell access. Everything builds in CI; only static files and one endpoint ship.',
    shipped: [
      'Lighthouse 100 / 100 / 100 / 100 on mobile across pages; home page JS under 8 KB gzipped',
      'Enquiry pipeline: validation, rate limiting, Cloudflare Turnstile verification, MySQL lead log and an outbox that retries when the API is down',
      'Strict Content-Security-Policy and security headers; secrets kept outside the web root',
      '194 Vitest unit tests, 272 Playwright end-to-end runs with axe accessibility checks, 62 PHPUnit tests, PHPStan level 8',
      'CI/CD with GitHub Actions: staging with smoke tests, then production',
    ],
    decisions: [
      {
        title: 'Static-first on shared hosting',
        why: 'The plan has no Node and no SSH, so Spring Boot or Node servers were ruled out. Astro builds to plain files; only one PHP endpoint runs on the server.',
      },
      {
        title: 'Never lose a lead',
        why: 'The client keeps a local outbox and retries after a 503, and the server stores every enquiry before the WhatsApp hand-off.',
      },
    ],
    stack: ['Astro', 'TypeScript', 'Tailwind CSS', 'PHP 8.5', 'MySQL / MariaDB', 'Cloudflare Turnstile', 'Playwright', 'GitHub Actions'],
    links: [
      { label: 'Live site', href: 'https://pritamtours.in' },
      { label: 'Source', href: 'https://github.com/shailendrabhosale/pritam-tours' },
    ],
  },
  {
    slug: 'campus-connect',
    name: 'Campus Connect',
    status: 'shipped',
    statusNote: 'Deployed on Azure',
    summary:
      'Event management system for a campus: organizers publish events, students register, and organizers track participation.',
    problem:
      'Two kinds of users act on the same events: organizers create and manage them, students discover and register. Each role needs its own permissions on one API.',
    shipped: [
      'REST APIs for authentication, events and registrations in Spring Boot',
      'JWT authentication with organizer and student role-based access control',
      'Participation metrics for organizers',
      'React front end; deployed on Azure',
    ],
    decisions: [],
    stack: ['Java', 'Spring Boot', 'Spring Data', 'MongoDB', 'JWT', 'React', 'Azure'],
    links: [],
  },
];
