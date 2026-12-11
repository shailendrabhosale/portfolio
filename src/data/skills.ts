export interface SkillGroup {
  label: string;
  items: readonly string[];
}

export const skills: readonly SkillGroup[] = [
  { label: 'Languages', items: ['Java 17 / 21', 'SQL', 'TypeScript', 'JavaScript'] },
  {
    label: 'Backend',
    items: ['Spring Boot 3', 'Spring Cloud Gateway', 'Spring Security (JWT, OAuth2)', 'REST', 'gRPC', 'WebSockets', 'JPA / Hibernate'],
  },
  { label: 'Data & messaging', items: ['PostgreSQL', 'MySQL', 'MongoDB', 'Redis', 'Kafka', 'Flyway'] },
  { label: 'Testing & quality', items: ['JUnit 5', 'Mockito', 'Testcontainers', 'Vitest', 'Playwright'] },
  { label: 'Infra & delivery', items: ['Docker / Compose', 'GitHub Actions', 'Azure', 'Linux / WSL', 'Git'] },
  { label: 'Frontend', items: ['React', 'Vite', 'Astro'] },
];
