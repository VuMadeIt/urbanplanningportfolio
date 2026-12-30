// Content that changes often lives here, so updating the site is a one-line edit.

/**
 * Optional: a live Instagram feed. Paste a Behold.so JSON feed URL (free plan works) and the
 * Social station will show his newest posts automatically instead of the list below.
 * https://behold.so  ->  connect @liamvutoronto  ->  "JSON feed" URL
 */
export const FEED_URL = '';

/** Reels on the Social station. Covers live in public/media/reels/<code>.jpg */
export const reels = [
  { code: 'DcOkmuiymGW', title: 'What is adaptive reuse?', by: '@liamvutoronto', when: 'August 2026', likes: 180, series: 'One Minute Urbanism' },
  { code: 'Db52C25Sbgu', title: 'What are third places?', by: '@liamvutoronto', when: 'August 2026', likes: 178, series: 'One Minute Urbanism' },
  { code: 'DYXmxBVxKOs', title: 'Greetings from Ookwemin Minising', by: 'with @monumentalprojects', when: 'May 2026', likes: 971 },
  { code: 'Ddr26Xez5Mc', title: 'Transforming Toronto’s laneways', by: 'with @lanewayproject', when: 'September 2026', likes: 170 },
  { code: 'DaLjq-hikR0', title: 'Invasive carp surveillance', by: 'with @trca_hq', when: 'June 2026', likes: 558 },
  { code: 'Dcj205zyRjI', title: 'Ontario planners, listen up', by: '@liamvutoronto', when: 'August 2026', likes: 57 },
  { code: 'DauwlDFx-px', title: 'Every planner’s dream', by: '@liamvutoronto', when: 'July 2026', likes: 139 },
  { code: 'DZ1i4ONktqW', title: 'These are climate stripes', by: 'with @trca_hq', when: 'June 2026', likes: 283 },
  { code: 'DaSmR4MSPtL', title: 'Don’t be afraid of conferences', by: '@liamvutoronto', when: 'July 2026', likes: 85 },
  { code: 'De97BNQyUl3', title: 'Vote today, until 8 p.m.', by: '@liamvutoronto', when: 'October 2026', likes: 3602 },
  { code: 'DZ51Bq-R6Ep', title: 'The Biidaasige Prize', by: 'with @monumentalprojects', when: 'June 2026', likes: 92 },
];

/**
 * The line, in riding order. Every stop is the same white-tiled subway station; only its one colour
 * changes, and that colour runs through the page you arrive at (see `[data-station]` in tokens.css).
 */
const WALL = '#e6e3dc';
export const stations = [
  { id: 'home', name: 'Liam Vu', wall: WALL, trim: '#1c1c1e', ink: '#1c1c1e' },
  { id: 'social', name: 'Social', wall: WALL, trim: '#b3242b', ink: '#b3242b' },
  { id: 'case-studies', name: 'Case studies', wall: WALL, trim: '#1d6b45', ink: '#1d6b45' },
  { id: 'projects', name: 'Projects', wall: WALL, trim: '#1f4fa3', ink: '#1f4fa3' },
  { id: 'art', name: 'Art', wall: WALL, trim: '#8a2a6b', ink: '#8a2a6b' },
  { id: 'contact', name: 'Contact', wall: WALL, trim: '#b84a16', ink: '#b84a16' },
];
