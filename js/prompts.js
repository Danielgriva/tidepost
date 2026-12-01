/* Tidepost — Prompts, Mineral Pigments, Atmospheres & Quiet Company Lanterns
 * Written with restraint, specificity, and honest human feeling.
 */

window.Tidepost = window.Tidepost || {};

window.Tidepost.PIGMENTS = [
  {
    id: "beeswax",
    name: "Beeswax",
    paper: "#f5cd82",
    paperEdge: "#d49844",
    core: "#fff5d6",
    glow: "242, 176, 78",
    reflection: "245, 188, 92",
    swatch: "#f2c572"
  },
  {
    id: "persimmon",
    name: "Persimmon",
    paper: "#ec9575",
    paperEdge: "#c45b3e",
    core: "#ffead9",
    glow: "234, 126, 82",
    reflection: "235, 134, 90",
    swatch: "#e58866"
  },
  {
    id: "celadon",
    name: "Celadon",
    paper: "#b5d6c2",
    paperEdge: "#6e9e84",
    core: "#f1fbf2",
    glow: "152, 210, 178",
    reflection: "148, 206, 174",
    swatch: "#9ec4ae"
  },
  {
    id: "plum",
    name: "Plum ash",
    paper: "#d2b1c4",
    paperEdge: "#946883",
    core: "#fdf1f6",
    glow: "208, 156, 188",
    reflection: "204, 152, 184",
    swatch: "#c39fb4"
  },
  {
    id: "seasalt",
    name: "Sea salt",
    paper: "#efe8d8",
    paperEdge: "#bfb298",
    core: "#fffdf5",
    glow: "235, 222, 192",
    reflection: "232, 218, 188",
    swatch: "#e8e0ce"
  }
];

window.Tidepost.RITUALS = {
  keep: {
    id: "keep",
    label: "Keep",
    badge: "Kept in the cove",
    summary: "Hold a small good moment before it fades. Anchors gently near the inner cove and stays in your log.",
    placeholder: "A small light from today worth keeping...",
    recipientPlaceholder: "For a future afternoon, or leave blank",
    actionLabel: "Hold to light & keep",
    stampColor: "#3c6e5c",
    prompts: [
      "What small sound, light, or ordinary kindness today made you glad you noticed it?",
      "Who made an ordinary day feel a little less heavy recently, even without realizing?",
      "What detail of this season — a smell, a song, a corner of a room — do you hope you never forget?",
      "What is one quiet proof that you have grown gentler or stronger than you used to be?",
      "If you could press one five-minute stretch of this past week between two pages, which would it be?"
    ]
  },
  unsaid: {
    id: "unsaid",
    label: "Unsaid",
    badge: "Carried across water",
    summary: "Words for someone you love, miss, or never got to thank. Drifts in the harbor and can be saved as a card to send.",
    placeholder: "What you wish they knew...",
    recipientPlaceholder: "For someone by name, or leave blank",
    actionLabel: "Hold to light & float",
    stampColor: "#a14027",
    prompts: [
      "If they were sitting across a quiet table tonight, what one true thing would you tell them?",
      "What is something someone did for you years ago that you still think about?",
      "When something small happens during the day, who do you still wish you could text first?",
      "What thank-you have you been putting off because it feels too big or too awkward to say casually?",
      "What would you tell a younger version of yourself who was trying so hard to figure things out?"
    ]
  },
  letgo: {
    id: "letgo",
    label: "Let go",
    badge: "Set adrift",
    summary: "Set down a weight you are tired of carrying. Drifts out past the headland and dissolves into quiet embers.",
    placeholder: "What you are ready to stop holding tonight...",
    recipientPlaceholder: "To the tide, or leave blank",
    actionLabel: "Hold to light & release",
    stampColor: "#355069",
    prompts: [
      "What worry are you rehearsing tonight that does not deserve any more of your sleep?",
      "What old version of how things were supposed to go are you ready to loosen your grip on?",
      "What small regret can you forgive yourself for before tomorrow begins?",
      "What expectation from someone else have you been carrying in your shoulders all week?",
      "If you could hand one heavy thought to the outgoing tide right now, what would it be?"
    ]
  }
};

window.Tidepost.ATMOSPHERES = [
  {
    id: "blue-hour",
    label: "Blue hour",
    tideNote: "Blue hour · calm tide",
    skyTop: "#091521",
    skyMid: "#14293d",
    skyHorizon: "#384858",
    skyGlow: "#7d645c",
    waterTop: "#132638",
    waterMid: "#0d1b28",
    waterDeep: "#071018",
    hillFar: "#101e2c",
    hillNear: "#0a151f",
    mistAlpha: 0.14,
    starAlpha: 0.78,
    rainCount: 0,
    fireflyCount: 9,
    lighthouseAlpha: 0.24,
    moonAlpha: 0.85,
    moonColor: "#f5ebd4",
    villageGlow: 0.92
  },
  {
    id: "soft-rain",
    label: "Soft rain",
    tideNote: "Soft rain passing",
    skyTop: "#0b141d",
    skyMid: "#172533",
    skyHorizon: "#2a3b49",
    skyGlow: "#425360",
    waterTop: "#13222e",
    waterMid: "#0c1721",
    waterDeep: "#070f16",
    hillFar: "#121f2a",
    hillNear: "#0b141c",
    mistAlpha: 0.24,
    starAlpha: 0.08,
    rainCount: 110,
    fireflyCount: 0,
    lighthouseAlpha: 0.30,
    moonAlpha: 0.18,
    moonColor: "#d9e4ec",
    villageGlow: 0.76
  },
  {
    id: "still-mist",
    label: "Still mist",
    tideNote: "Low coastal mist",
    skyTop: "#12212c",
    skyMid: "#223845",
    skyHorizon: "#46606b",
    skyGlow: "#6f858b",
    waterTop: "#203642",
    waterMid: "#14242e",
    waterDeep: "#0b161e",
    hillFar: "#1c2f3a",
    hillNear: "#12212b",
    mistAlpha: 0.48,
    starAlpha: 0.22,
    rainCount: 0,
    fireflyCount: 4,
    lighthouseAlpha: 0.40,
    moonAlpha: 0.52,
    moonColor: "#eef4f0",
    villageGlow: 0.56
  },
  {
    id: "first-light",
    label: "First light",
    tideNote: "First light · still water",
    skyTop: "#1c334a",
    skyMid: "#385a73",
    skyHorizon: "#b58b7e",
    skyGlow: "#e2b895",
    waterTop: "#495d6e",
    waterMid: "#283d4f",
    waterDeep: "#142330",
    hillFar: "#273b4c",
    hillNear: "#1a2a38",
    mistAlpha: 0.26,
    starAlpha: 0.12,
    rainCount: 0,
    fireflyCount: 0,
    lighthouseAlpha: 0.12,
    moonAlpha: 0.22,
    moonColor: "#fff6e6",
    villageGlow: 0.26
  }
];

/* Quiet Company: carefully authored, grounded, un-cliché fellow traveler lanterns.
 * No corporate positivity, no artificial usernames — just small true moments drifting nearby.
 */
window.Tidepost.COMPANION_LANTERNS = [
  {
    id: "companion-1",
    ritual: "keep",
    pigment: "beeswax",
    recipient: "For a Tuesday in autumn",
    message: "My dad still leaves the porch light on whenever I drive home late, even though I am thirty-one and have my own keys.",
    stamp: "Fellow traveler · Inner cove",
    isCompanion: true
  },
  {
    id: "companion-2",
    ritual: "unsaid",
    pigment: "persimmon",
    recipient: "For Grandmother",
    message: "I finally learned how to make your broth without calling you halfway through. It tastes almost right, except the kitchen is too quiet.",
    stamp: "Fellow traveler · Middle channel",
    isCompanion: true
  },
  {
    id: "companion-3",
    ritual: "keep",
    pigment: "celadon",
    recipient: "",
    message: "The shelter cat who hid behind the washing machine for three weeks fell asleep on my shoe tonight. I did not move my foot for forty minutes.",
    stamp: "Fellow traveler · Inner cove",
    isCompanion: true
  },
  {
    id: "companion-4",
    ritual: "unsaid",
    pigment: "seasalt",
    recipient: "For the friend I drifted from",
    message: "Every time it starts raining hard in the afternoon, I still think of us sharing one broken umbrella outside the train station and laughing until our ribs hurt.",
    stamp: "Fellow traveler · Middle channel",
    isCompanion: true
  },
  {
    id: "companion-5",
    ritual: "keep",
    pigment: "plum",
    recipient: "For myself next winter",
    message: "You survived the hardest year of your life and still remembered to water the basil on the windowsill. That counts for more than you think.",
    stamp: "Fellow traveler · Inner cove",
    isCompanion: true
  },
  {
    id: "companion-6",
    ritual: "unsaid",
    pigment: "beeswax",
    recipient: "For Mr. Tan from 10th grade",
    message: "You wrote 'keep writing, you notice things other people miss' in the margin of a paper I almost threw away. I still keep that page in a folder.",
    stamp: "Fellow traveler · Middle channel",
    isCompanion: true
  },
  {
    id: "companion-7",
    ritual: "keep",
    pigment: "persimmon",
    recipient: "",
    message: "A stranger on the bus handed me a tissue without making it awkward when I was trying not to cry. I hope their tea is always the right temperature.",
    stamp: "Fellow traveler · Inner cove",
    isCompanion: true
  }
];
