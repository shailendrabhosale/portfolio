/** Internships, newest first. Wording follows the résumé; keep the two in sync. */
export interface Role {
  title: string;
  company: string;
  place: string;
  start: string; // YYYY-MM
  end: string;   // YYYY-MM
  points: readonly string[];
  stack: readonly string[];
}

export const experience: readonly Role[] = [
  {
    title: 'Software Developer Intern',
    company: 'Corazonkare Pvt. Ltd.',
    place: 'Pune',
    start: '2026-02',
    end: '2026-03',
    points: [
      'Built backend microservices and REST APIs in Java 17 and Spring Boot for a FHIR-compliant healthcare platform with EMR/EHR integrations.',
      'Connected services asynchronously with gRPC and Apache Kafka for more reliable, fault-tolerant workflows.',
      'Secured endpoints with Spring Security and JWT authentication around sensitive health data.',
    ],
    stack: ['Java 17', 'Spring Boot', 'Kafka', 'gRPC', 'Spring Security'],
  },
  {
    title: 'Software Developer Intern',
    company: 'EdMeta Technology',
    place: 'Pune',
    start: '2025-07',
    end: '2025-12',
    points: [
      'Built and maintained 10+ REST APIs with Spring Boot, Spring Data JPA and Hibernate on PostgreSQL.',
      'Cut API latency by about 30% on high-frequency operations through query optimization and indexing.',
      'Added Kafka-based event-driven communication between modules, plus validation, structured error handling and logging.',
      'Wrote unit and integration tests with JUnit and Mockito.',
    ],
    stack: ['Spring Boot', 'JPA / Hibernate', 'PostgreSQL', 'Kafka', 'JUnit'],
  },
  {
    title: 'Project Intern',
    company: 'CloudTool Technologies Pvt. Ltd.',
    place: 'Pune',
    start: '2024-04',
    end: '2024-06',
    points: [
      'Automated CRM workflows with Zoho Creator and Deluge, cutting manual effort by about 25%.',
      'Integrated REST APIs across enterprise modules to keep business data in sync in real time.',
    ],
    stack: ['Zoho Creator', 'Deluge', 'REST'],
  },
];
