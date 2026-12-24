/**
 * Single source of truth for personal data. Edit this file, not the components.
 * Any field left `null` is simply not rendered (no placeholder ever ships).
 */
export interface Profile {
  name: string;
  shortName: string;
  role: string;
  tagline: string;
  location: string;
  githubUser: string;
  /** Public contact email. null = hide the email link. */
  email: string | null;
  /** Full https URL to LinkedIn profile. null = hide. */
  linkedin: string | null;
  /** Path under /public (e.g. "/Shailendra_Bhosale.pdf"). Rendered only if the file exists at build time. */
  resumePath: string;
  availability: readonly string[];
  education: { degree: string; school: string | null; year: string };
  certifications: readonly { name: string; issuer: string; url?: string }[];
  recognition: readonly string[];
}

export const profile: Profile = {
  name: 'Shailendra Bhosale',
  shortName: 'Shailendra',
  role: 'Backend Engineer · Java & Spring Boot',
  tagline:
    'I build backend services that stay correct under retries, reconnects and failures, and I write down why every decision was made.',
  location: 'India',
  githubUser: 'shailendrabhosale',
  email: 'shailendraraje2003@gmail.com',
  linkedin: 'https://www.linkedin.com/in/shailendrabhosale',
  resumePath: '/Shailendra_Bhosale.pdf',
  availability: ['Open to SDE-1 / backend roles', 'Immediate joiner', 'Open to relocate anywhere'],
  education: {
    degree: 'B.E. Computer Engineering',
    school: 'NBN Sinhgad Technical Institutes Campus, Savitribai Phule Pune University',
    year: '2025',
  },
  certifications: [{ name: 'AZ-900: Azure Fundamentals', issuer: 'Microsoft' }],
  recognition: [
    'Winner, NBN Techtonic Code-a-thon',
    'Runner-up, InnovateYou National Level Techathon 2.0',
  ],
};

export const githubUrl = `https://github.com/${profile.githubUser}`;
