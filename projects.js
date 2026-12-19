// ============================================================
//  PROJECT DATA — the single source for the glass deck cards
//  and every case-file view. Edit here; the site reads this file.
// ============================================================
// Fields
//   id, order                 unique id; display order (1 = first card)
//   name, lower, tagline      card wordmark, keep-lowercase flag, serif italic line
//   category, year            editorial meta (year shows as a placeholder if not real)
//   description               one-line factual summary
//   overview, motivation      long-form copy; null shows a placeholder
//   features[]                strings; "[ ... ]" items show as dashed placeholders
//   technologies[]            strings; empty shows placeholder chips
//   process[]                 [{ title, text }]; empty shows placeholder steps
//   thumbnail                 image path for the card face, or null
//   heroImage                 image path for the large detail image, or null
//   screenshots[]             [{ src, alt }] or plain image paths
//   github, liveDemo          URLs, or null for placeholders
//   accent                    small spectral accent on the card edge

export const PROJECTS = [
  {
    id: 'ta-ding',
    order: 1,
    name: 'TA-DING!',
    lower: false,
    tagline: 'An idea for a more intentional day.',
    category: 'PRODUCTIVITY / TO-DO',
    year: null,
    accent: '#ffb37a',
    description: 'A productivity and to-do list application.',
    overview: null,
    motivation: null,
    features: ['To-do list workflow', 'Productivity-focused interface', '[ ADD FEATURE ]'],
    technologies: [],
    process: [],
    thumbnail: null,
    heroImage: null,
    screenshots: [],
    github: null,
    liveDemo: null,
  },
  {
    id: 'recordo',
    order: 2,
    name: 'RECORDO',
    lower: false,
    tagline: 'Capturing moments, differently.',
    category: 'VOICE / AUDIO',
    year: null,
    accent: '#c3a6ff',
    description: 'A voice recorder featuring a distinctive vinyl-inspired recording experience.',
    overview: null,
    motivation: null,
    features: ['Voice recording', 'Vinyl-inspired recording experience', '[ ADD FEATURE ]'],
    technologies: [],
    process: [],
    thumbnail: null,
    heroImage: null,
    screenshots: [],
    github: null,
    liveDemo: null,
  },
  {
    id: 'focusknob',
    order: 3,
    name: 'focusknob.',
    lower: true,
    tagline: 'Finding focus in a noisy world.',
    category: 'FOCUS / TIMER',
    year: null,
    accent: '#8fb8ff',
    description: 'A Pomodoro timer and focus management application.',
    overview: null,
    motivation: null,
    features: ['Pomodoro timer', 'Focus management tools', '[ ADD FEATURE ]'],
    technologies: [],
    process: [],
    thumbnail: null,
    heroImage: null,
    screenshots: [],
    github: null,
    liveDemo: null,
  },
  {
    id: 'notecards',
    order: 4,
    name: 'NOTECARDS',
    lower: false,
    tagline: 'Thoughts, arranged beautifully.',
    category: 'NOTES / MINIMAL UI',
    year: null,
    accent: '#ffe0c2',
    description: 'A minimal card-based note-taking application.',
    overview: null,
    motivation: null,
    features: ['Card-based note-taking', 'Minimal writing interface', '[ ADD FEATURE ]'],
    technologies: [],
    process: [],
    thumbnail: null,
    heroImage: null,
    screenshots: [],
    github: null,
    liveDemo: null,
  },
  {
    id: 'ai-ml',
    order: 5,
    name: 'AI / MACHINE LEARNING',
    lower: false,
    tagline: 'Experiments in machine curiosity.',
    category: 'ARTIFICIAL INTELLIGENCE / ML',
    year: null,
    accent: '#9fb7ff',
    description: 'A collection of artificial intelligence and machine learning experiments.',
    overview: null,
    motivation: null,
    features: ['Artificial intelligence experiments', 'Machine learning experiments', '[ ADD EXPERIMENT ]'],
    technologies: [],
    process: [],
    thumbnail: null,
    heroImage: null,
    screenshots: [],
    github: null,
    liveDemo: null,
  },
];

export default PROJECTS;
