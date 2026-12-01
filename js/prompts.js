/* Tidepost — Prompts, Mineral Pigments, Atmospheres & Quiet Company Lanterns
 * Written with restraint, specificity, and honest human feeling.
 */

window.Tidepost = window.Tidepost || {};

window.Tidepost.PIGMENTS = [
  {
    id: "beeswax",
    name: "Marigold",
    paper: "#ffd26e",
    paperEdge: "#d68228",
    core: "#fff8db",
    glow: "255, 184, 68",
    reflection: "255, 194, 86",
    swatch: "#f7be52"
  },
  {
    id: "persimmon",
    name: "Persimmon",
    paper: "#ff8666",
    paperEdge: "#c94228",
    core: "#ffece0",
    glow: "252, 114, 74",
    reflection: "252, 128, 86",
    swatch: "#f07254"
  },
  {
    id: "sakura",
    name: "Blush rose",
    paper: "#ffa3ba",
    paperEdge: "#c75074",
    core: "#fff0f4",
    glow: "255, 136, 170",
    reflection: "255, 150, 180",
    swatch: "#f285a2"
  },
  {
    id: "amber",
    name: "Tangerine",
    paper: "#ffa556",
    paperEdge: "#c95a1c",
    core: "#fff1dc",
    glow: "255, 148, 58",
    reflection: "255, 160, 74",
    swatch: "#f2923c"
  },
  {
    id: "celadon",
    name: "Seafoam jade",
    paper: "#8ce8c6",
    paperEdge: "#3b9c80",
    core: "#edfff7",
    glow: "102, 224, 184",
    reflection: "112, 226, 188",
    swatch: "#6ed4b2"
  },
  {
    id: "indigo",
    name: "Cerulean",
    paper: "#8ac8ff",
    paperEdge: "#3a78bd",
    core: "#edf6ff",
    glow: "110, 184, 255",
    reflection: "124, 192, 255",
    swatch: "#6eb2f0"
  },
  {
    id: "plum",
    name: "Twilight orchid",
    paper: "#e39cd2",
    paperEdge: "#9a4b88",
    core: "#fff0fa",
    glow: "224, 134, 202",
    reflection: "228, 146, 208",
    swatch: "#d47ebf"
  },
  {
    id: "seasalt",
    name: "Warm pearl",
    paper: "#f7ecd6",
    paperEdge: "#c2a880",
    core: "#fffdf6",
    glow: "244, 226, 186",
    reflection: "244, 226, 190",
    swatch: "#ede0c4"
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
    skyTop: "#0a1730",
    skyMid: "#19355c",
    skyHorizon: "#53486e",
    skyGlow: "#c87d68",
    waterTop: "#1c3352",
    waterMid: "#10233a",
    waterDeep: "#071220",
    hillFar: "#17253d",
    hillNear: "#0c1728",
    mistAlpha: 0.16,
    starAlpha: 0.82,
    rainCount: 0,
    fireflyCount: 9,
    lighthouseAlpha: 0.28,
    moonAlpha: 0.88,
    moonColor: "#fff0cf",
    villageGlow: 0.96
  },
  {
    id: "soft-rain",
    label: "Soft rain",
    tideNote: "Soft rain passing",
    skyTop: "#0b1a2b",
    skyMid: "#193852",
    skyHorizon: "#385670",
    skyGlow: "#736a84",
    waterTop: "#1a3347",
    waterMid: "#0e2030",
    waterDeep: "#07111c",
    hillFar: "#15283b",
    hillNear: "#0c1824",
    mistAlpha: 0.25,
    starAlpha: 0.10,
    rainCount: 110,
    fireflyCount: 0,
    lighthouseAlpha: 0.34,
    moonAlpha: 0.22,
    moonColor: "#dceaf7",
    villageGlow: 0.84
  },
  {
    id: "still-mist",
    label: "Still mist",
    tideNote: "Low coastal mist",
    skyTop: "#0f2738",
    skyMid: "#214b60",
    skyHorizon: "#527a88",
    skyGlow: "#b4988e",
    waterTop: "#244757",
    waterMid: "#142f3e",
    waterDeep: "#0a1a24",
    hillFar: "#1c3948",
    hillNear: "#102532",
    mistAlpha: 0.44,
    starAlpha: 0.26,
    rainCount: 0,
    fireflyCount: 5,
    lighthouseAlpha: 0.42,
    moonAlpha: 0.56,
    moonColor: "#f3f6ea",
    villageGlow: 0.66
  },
  {
    id: "first-light",
    label: "First light",
    tideNote: "First light · still water",
    skyTop: "#182e54",
    skyMid: "#445786",
    skyHorizon: "#c9747c",
    skyGlow: "#f5b87e",
    waterTop: "#545d78",
    waterMid: "#293d5a",
    waterDeep: "#122138",
    hillFar: "#2a3854",
    hillNear: "#19263c",
    mistAlpha: 0.26,
    starAlpha: 0.14,
    rainCount: 0,
    fireflyCount: 0,
    lighthouseAlpha: 0.16,
    moonAlpha: 0.24,
    moonColor: "#fff6e0",
    villageGlow: 0.34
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
    pigment: "sakura",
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
    pigment: "indigo",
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
    pigment: "amber",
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
