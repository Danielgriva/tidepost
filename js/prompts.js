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
    id: "seed-1",
    ritual: "unsaid",
    pigment: "beeswax",
    recipient: "For the one who walked me home",
    message: "I still look up whenever the sky turns dark after rain and think of you walking beside me under the streetlights. You never tried to be loud about caring, yet somehow you turned the dullest evenings into something golden I still carry.",
    stamp: "Fellow traveler · Inner cove",
    isCompanion: true,
    isSeed: true,
    witnessCount: 3,
    song: {
      provider: "deezer",
      id: "3128096",
      title: "Yellow",
      artist: "Coldplay",
      artwork: "https://cdn-images.dzcdn.net/images/cover/970dce98eeea6729244c0ae71707a83d/250x250-000000-80-0-0.jpg",
      trackUrl: "https://www.deezer.com/track/3128096",
      lyric: "Look at the stars, look how they shine for you"
    }
  },
  {
    id: "seed-2",
    ritual: "keep",
    pigment: "persimmon",
    recipient: "For my favorite person",
    message: "Love stopped feeling like fireworks to me the day I realized my favorite part of the week is just sitting next to you in quiet traffic with groceries in the backseat. If I get to grow old alongside that kind of ordinary peace, it is more than enough.",
    stamp: "Fellow traveler · Middle channel",
    isCompanion: true,
    isSeed: true,
    witnessCount: 5,
    song: {
      provider: "deezer",
      id: "2801558052",
      title: "BIRDS OF A FEATHER",
      artist: "Billie Eilish",
      artwork: "https://cdn-images.dzcdn.net/images/cover/5d284b31cb9ddeb1a0c79aede5a94e1c/250x250-000000-80-0-0.jpg",
      trackUrl: "https://www.deezer.com/track/2801558052",
      lyric: "I want you to stay 'til I'm in the grave"
    }
  },
  {
    id: "seed-3",
    ritual: "unsaid",
    pigment: "plum",
    recipient: "For the friend I never told",
    message: "Every time you laugh and nudge my shoulder, I rehearse telling you that it has been you from the very beginning. I keep swallowing the words because I would rather have you in my life quietly than risk losing the warmth between us.",
    stamp: "Fellow traveler · Inner cove",
    isCompanion: true,
    isSeed: true,
    witnessCount: 4,
    song: {
      provider: "deezer",
      id: "2238153377",
      title: "From The Start",
      artist: "Laufey",
      artwork: "https://cdn-images.dzcdn.net/images/cover/497515366a19189203786c2315eb6609/250x250-000000-80-0-0.jpg",
      trackUrl: "https://www.deezer.com/track/2238153377",
      lyric: "Don't you notice how I get quiet when there's no one else around?"
    }
  },
  {
    id: "seed-4",
    ritual: "keep",
    pigment: "seasalt",
    recipient: "For the nights I learned to stay",
    message: "So many plans slipped through my fingers this year, and for a long time I felt empty-handed. Tonight under this crescent moon, it finally sank in that the tenderness I still know how to give cannot be taken away from me.",
    stamp: "Fellow traveler · Middle channel",
    isCompanion: true,
    isSeed: true,
    witnessCount: 2,
    song: {
      provider: "deezer",
      id: "2365569495",
      title: "My Love Mine All Mine",
      artist: "Mitski",
      artwork: "https://cdn-images.dzcdn.net/images/cover/db69f7d3ea280f1155256705735648cd/250x250-000000-80-0-0.jpg",
      trackUrl: "https://www.deezer.com/track/2365569495",
      lyric: "Nothing in the world belongs to me, but my love, mine, all mine"
    }
  },
  {
    id: "seed-5",
    ritual: "keep",
    pigment: "celadon",
    recipient: "For anyone carrying too much tonight",
    message: "When you give everything you have and still come up short, the exhaustion sits deeper than sleep can reach. If you are reading this on a heavy night, you do not have to hold it all together right now — let one small light keep watch while you rest.",
    stamp: "Fellow traveler · Inner cove",
    isCompanion: true,
    isSeed: true,
    witnessCount: 6,
    song: {
      provider: "deezer",
      id: "3106505",
      title: "Fix You",
      artist: "Coldplay",
      artwork: "https://cdn-images.dzcdn.net/images/cover/8a1a3e7c5e46b5f763328d95431ac19a/250x250-000000-80-0-0.jpg",
      trackUrl: "https://www.deezer.com/track/3106505",
      lyric: "Lights will guide you home, and ignite your bones"
    }
  },
  {
    id: "seed-6",
    ritual: "unsaid",
    pigment: "beeswax",
    recipient: "For an older version of us",
    message: "Even though our paths curved in different directions, I never stopped hoping you wake up on quiet mornings and feel genuinely glad to be where you are. Some people leave your daily life and still keep a warm corner of your heart forever.",
    stamp: "Fellow traveler · Middle channel",
    isCompanion: true,
    isSeed: true,
    witnessCount: 3,
    song: {
      provider: "deezer",
      id: "1893468537",
      title: "Happiness",
      artist: "Rex Orange County",
      artwork: "https://cdn-images.dzcdn.net/images/cover/941d45a4053e55a13bc2c55e7f72de1e/250x250-000000-80-0-0.jpg",
      trackUrl: "https://www.deezer.com/track/1893468537",
      lyric: "I'll be the one that stays 'til the end"
    }
  }
];
