/**
 * Everything personal lives here. Edit this file (and .env) — nothing else needs to change.
 * The about text below is sample copy: replace it with your own words.
 */
const env = import.meta.env;

export const config = {
  name: 'mob',
  /** 2–4 short sentences. Shown on the wooden sign at the front of the island. */
  about: [
    "Hi, I'm mob,",
    'a developer & programmer from Slovakia. I like making programs and websites like this one.',
    'Leave a note in the guestbook. I read every one. Don\'t forget to greet Milo :3',
  ],

  discordId: (env.VITE_DISCORD_ID as string | undefined)?.trim() || '',

  socials: {
    github: {
      label: 'GitHub',
      handle: (env.VITE_GITHUB_USER as string | undefined)?.trim() || 'your-github',
      url: (h: string) => `https://github.com/${encodeURIComponent(h)}`,
    },
    instagram: {
      label: 'Instagram',
      handle: (env.VITE_INSTAGRAM_USER as string | undefined)?.trim() || 'your-instagram',
      url: (h: string) => `https://instagram.com/${encodeURIComponent(h)}`,
    },
  },

  supabase: {
    url: (env.VITE_SUPABASE_URL as string | undefined)?.trim() || '',
    anonKey: (env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() || '',
  },

  guestbook: {
    nameMax: 24,
    messageMax: 140,
    cooldownMs: 30_000,
    shown: 6,
  },
} as const;

export type SectionId = 'overview' | 'about' | 'links' | 'presence' | 'guestbook';
