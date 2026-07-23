export interface PersonalInfo {
  id: string;
  name: string;
  role: string;
  tagline: string;
  location: string;
  availability: string;
  avatar: string;
  resumeFile: string;
}

export interface Highlight {
  id: string;
  label: string;
  value: string;
}

export interface About {
  summary: string;
  highlights: Highlight[];
  softSkills: string[];
}

export interface ExperienceLink {
  label: string;
  url: string;
}

export interface ExperienceEntry {
  id: string;
  type: string;
  title: string;
  organization: string;
  startDate: string;
  endDate: string;
  current: boolean;
  location: string;
  description: string;
  highlights: string[];
  technologies: string[];
  skills: string[];
  images: string[];
  links: ExperienceLink[];
  icon: string;
  color: string;
}

export interface EducationEntry {
  id: string;
  degree: string;
  institution: string;
  location: string;
  startDate: string;
  endDate: string;
  status: "completed" | "expected" | string;
  description: string;
}

export interface ProjectStat {
  label: string;
  value: string;
}

export interface ProjectLink {
  label: string;
  url: string;
}

export interface Project {
  id: string;
  title: string;
  year: string;
  summary: string;
  description: string[];
  technologies: string[];
  stats: ProjectStat[];
  image: string;
  links: ProjectLink[];
  featured: boolean;
}

export interface SkillCategory {
  id: string;
  name: string;
  items: string[];
}

export interface Skills {
  categories: SkillCategory[];
}

export interface Certification {
  id: string;
  title: string;
  issuer: string;
  year: string;
}

export interface ResumeInfo {
  fileUrl: string;
  lastUpdated: string;
}

export interface SocialLink {
  id: string;
  platform: string;
  url: string;
  icon: string;
}

export interface ContactInfo {
  email: string;
  phone: string;
  location: string;
  formEndpoint: string;
  message: string;
}

export interface ThemeColors {
  background: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  text: string;
  textMuted: string;
  accentPass: string;
  accentWarn: string;
  accentFail: string;
  accentInfo: string;
}

export interface ThemeFonts {
  display: string;
  body: string;
  mono: string;
}

export interface Theme {
  mode: string;
  colors: ThemeColors;
  fonts: ThemeFonts;
}

export interface Seo {
  title: string;
  description: string;
  keywords: string[];
  ogImage: string;
}

export interface Statistic {
  id: string;
  label: string;
  value: string;
}

export interface FutureSections {
  blogs: unknown[];
  publications: unknown[];
  openSourceContributions: unknown[];
  speakingEngagements: unknown[];
  awards: unknown[];
}

export interface PortfolioData {
  personal: PersonalInfo;
  about: About;
  experience: ExperienceEntry[];
  education: EducationEntry[];
  projects: Project[];
  skills: Skills;
  certifications: Certification[];
  resume: ResumeInfo;
  socialLinks: SocialLink[];
  contact: ContactInfo;
  theme: Theme;
  seo: Seo;
  statistics: Statistic[];
  futureSections: FutureSections;
}
