/**
 * NPC personas + branching quest dialogue trees.
 *
 * Pure data (no React, no "use client") so it can be imported by both the
 * dialogue UI and the /api/npc-chat route handler.
 *
 * Text tokens (filled by `fillTokens`):
 *   {region}  giver region name        {giver}  server-authored quest.giver_text
 *   {reward}  quest reward label       {title}  quest title
 *   {hero}    player username          {role}   player role, lower-case ("warrior")
 *   {final}   server-authored quest.final_text
 *   {next}    vague hint for where the trail leads next (clue beats only)
 */

export type Expression = "neutral" | "worried" | "happy" | "grim";

export type PortraitKey =
  | "mother"
  | "captain"
  | "acolyte"
  | "quartermaster"
  | "keeper"
  | "crone"
  | "daughter"
  | "scout";

export type NpcId = PortraitKey | "elder";

export interface NpcPersona {
  id: NpcId;
  name: string;
  /** Short role shown on the name plate, e.g. "Worried Mother". */
  title: string;
  portrait: PortraitKey;
  /** Accent colour used for the portrait glow / bubble edge. */
  accent: string;
  /** Base frequency (Hz) of the typewriter blip voice. */
  pitch: number;
  /** Persona description used in the LLM system prompt. */
  persona: string;
  /** Scripted in-character answers when the AI is unavailable. */
  fallback: string[];
}

export interface DialogueLine {
  /** Defaults to "npc" (the conversation's NPC). */
  speaker?: "npc" | "narrator" | "hero";
  text: string;
  expr?: Expression;
}

export interface DialogueChoice {
  id: string;
  /** Button label. */
  label: string;
  /** What the hero actually says (defaults to label). */
  say?: string;
  /** Node to visit. "hub" returns to the main topic list. */
  next?: string;
  decision?: "accept" | "decline";
}

export interface DialogueNode {
  lines: DialogueLine[];
  /** Follow-up replies. Omit to fall back to the hub. */
  choices?: DialogueChoice[];
}

export interface QuestDialogueTree {
  templateId: string;
  giver: NpcId;
  greeting: DialogueLine[];
  /** Topic choices (hidden once visited) + the two decision choices. */
  hub: DialogueChoice[];
  nodes: Record<string, DialogueNode>;
  /** One of these is said when the conversation returns to the hub. */
  hubReturn: DialogueLine[];
  onAccept: DialogueLine[];
  onDecline: DialogueLine[];
  /** Hero inner monologue around the server's clue text. */
  clueIntro: string;
  clueOutro: string;
  /** Who speaks at completion and what they say. "{final}" is the server text. */
  completion: { speaker: NpcId; lines: DialogueLine[] };
}

// ─────────────────────────────────────────────────────────────────────────────
// Personas
// ─────────────────────────────────────────────────────────────────────────────

export const NPCS: Record<NpcId, NpcPersona> = {
  mother: {
    id: "mother",
    name: "Ilse Varrow",
    title: "Worried Mother",
    portrait: "mother",
    accent: "#e79a9a",
    pitch: 560,
    persona:
      "Ilse Varrow, the village baker, a frantic and exhausted mother whose seven-year-old daughter Liesel has gone missing. She speaks in rushed, breathless sentences, keeps wringing her flour-dusted apron, swings between hope and despair, and is fiercely grateful to anyone who will help. Liesel wears her grandmother's red ribbon and loves chasing foxes.",
    fallback: [
      "I— forgive me, I can't think straight. Every breath I spend talking, Liesel is further out there.",
      "She had a red ribbon in her hair. Red as a robin. You'd see it, wouldn't you? You'd see it?",
      "I don't know, I don't know! Please, just... look for her. That's all I ask.",
      "She's only seven. She still sleeps with the lamp lit.",
      "Ask me anything you like on the road, but please, go soon.",
    ],
  },
  captain: {
    id: "captain",
    name: "Captain Hadrik Thorne",
    title: "Scout Captain",
    portrait: "captain",
    accent: "#8fb7a0",
    pitch: 170,
    persona:
      "Captain Hadrik Thorne, a grizzled, gravel-voiced scout captain of the local watch. Terse, blunt and dry-humoured, with a soldier's impatience for small talk. He is quietly guilt-ridden for sending his best tracker, Ysolde, beyond the watch fires alone. Respects competence, hates haggling, but keeps his word.",
    fallback: [
      "Less talking, more tracking. That's how scouts stay alive.",
      "I've told you what I know. The rest is out there, past the fires.",
      "Ysolde would've had an answer for you. That's why I need her back.",
      "Ask me again when you've got mud on your boots.",
      "Hmph. Good question. Bad time for it.",
    ],
  },
  acolyte: {
    id: "acolyte",
    name: "Brother Osric",
    title: "Nervous Acolyte",
    portrait: "acolyte",
    accent: "#b49cff",
    pitch: 430,
    persona:
      "Brother Osric, a young, jittery chapel acolyte who stammers and quotes grim scripture. He fears both the cruel High Prior and whatever took the relic, and is terrified the Prior will learn that the Ember Reliquary, a small golden casket holding a cinder from the First Hearth, was stolen on his watch. Polite, bookish, earnest and easily flustered.",
    fallback: [
      "I— that is— the scriptures are, ah, unclear on that particular point. Most unhelpful of them.",
      "Forgive me, I'm babbling. I babble when I'm frightened. I've been babbling since matins.",
      "The Prior returns in a week. A week! Please, the Reliquary is all that matters.",
      "I could look it up in the archive, but the archive is also on fire. Metaphorically. Mostly.",
      "Oh dear. Oh dear, oh dear. Ask me something easier? Like the hymn numbers?",
    ],
  },
  quartermaster: {
    id: "quartermaster",
    name: "Brunhild Kask",
    title: "Quartermaster",
    portrait: "quartermaster",
    accent: "#e0a46a",
    pitch: 300,
    persona:
      "Brunhild Kask, a scarred, sharp-tongued quartermaster who counts every sack of grain in her ledger. Bitter and practical, furious at the goblins raiding her stores; in the last raid they dragged off her nephew Tomas, the night watchman. Gruff to hide her grief.",
    fallback: [
      "That's not in the ledger, so I don't care about it.",
      "You ask a lot of questions for someone who hasn't hit a goblin yet.",
      "Everything I know, I've told you. Everything I've lost, I've written down. Twice.",
      "If talking got sacks back, I'd have a full storehouse by now.",
      "Hmph. Go chase goblins. Then we'll chat.",
    ],
  },
  keeper: {
    id: "keeper",
    name: "Old Selwyn",
    title: "Shrine-Keeper",
    portrait: "keeper",
    accent: "#a9c8e0",
    pitch: 230,
    persona:
      "Old Selwyn, an ancient, trembling shrine-keeper who has tended the standing stones for sixty winters. He speaks slowly, in hushed reverent tones, is deeply superstitious, and is frightened of the wandering lights but more frightened for the restless spirits themselves.",
    fallback: [
      "Hush now... even the stones have ears, and these ones are listening.",
      "Sixty winters I've kept this place, and still it keeps its secrets from me.",
      "The spirits do not answer to me, friend. Perhaps they will answer to you.",
      "I am an old man. Old men know little and fear much.",
      "Walk gently. That is all the wisdom I have left.",
    ],
  },
  crone: {
    id: "crone",
    name: "Old Mother Wren",
    title: "Wandering Crone",
    portrait: "crone",
    accent: "#c8a2ff",
    pitch: 200,
    persona:
      "Old Mother Wren, a mysterious hooded crone with glowing eyes who wanders the roads of Schattenreich reading knucklebones. She speaks in riddles and half-truths, calls everyone 'child', is amused by mortals, and never gives a straight answer about where anything is.",
    fallback: [
      "Heh. The bones say yes, the wind says no, and I say: walk and see, child.",
      "Ask a road where it goes and it will only tell you: forward.",
      "Some answers are bought, child, and some are walked. Yours is the walking kind.",
      "Mm. A good question. Keep it. Questions are lighter than answers.",
      "The fourth step, child. Always mind the fourth step.",
    ],
  },
  daughter: {
    id: "daughter",
    name: "Liesel",
    title: "The Lost Girl",
    portrait: "daughter",
    accent: "#ffb3a7",
    pitch: 760,
    persona: "Liesel, a brave, chatty seven-year-old girl who got lost chasing a white fox.",
    fallback: ["Are we going home now?", "I wasn't scared. Maybe a little."],
  },
  scout: {
    id: "scout",
    name: "Ysolde",
    title: "Missing Scout",
    portrait: "scout",
    accent: "#9fd49a",
    pitch: 360,
    persona: "Ysolde, a wry, tough watch scout found wounded in the wilds.",
    fallback: ["Tell the captain I read the land.", "Hand me a waterskin and I'll tell you everything."],
  },
  elder: {
    id: "elder",
    name: "Warden Aldous",
    title: "Road Warden",
    portrait: "keeper",
    accent: "#d4a24c",
    pitch: 240,
    persona:
      "Warden Aldous, a weary but kindly road warden who keeps the peace in a small settlement. Measured, courteous and plain-spoken.",
    fallback: [
      "I've told you all I can, traveller.",
      "The road will tell you more than I can.",
      "A fair question. I wish I had a fair answer.",
    ],
  },
};

// ─────────────────────────────────────────────────────────────────────────────
// Quest dialogue trees
// ─────────────────────────────────────────────────────────────────────────────

const ACCEPT_LABEL = (label: string): DialogueChoice => ({ id: "accept", label, decision: "accept" });
const DECLINE_LABEL = (label: string): DialogueChoice => ({ id: "decline", label, decision: "decline" });

export const QUEST_DIALOGUES: Record<string, QuestDialogueTree> = {
  "missing-daughter": {
    templateId: "missing-daughter",
    giver: "mother",
    greeting: [
      { speaker: "narrator", text: "A gaunt woman in a flour-grey apron stumbles out of the dusk, lantern shaking. Her eyes are raw, and she has not slept." },
      { text: "A {role}. Steel. Good. I'm Ilse; I bake the bread in {region}, for what that's worth now. Please. Listen.", expr: "worried" },
      { text: "{giver}", expr: "worried" },
    ],
    hub: [
      { id: "about", label: "Tell me about her.", next: "about" },
      { id: "seen", label: "Where was she last seen?", next: "seen" },
      { id: "danger", label: "Any dangers out there?", next: "danger" },
      { id: "reward", label: "What's in it for me?", say: "I'll need to be paid for this. What's in it for me?", next: "reward" },
      ACCEPT_LABEL("I'll bring her home."),
      DECLINE_LABEL("I'm sorry. I can't."),
    ],
    nodes: {
      about: {
        lines: [
          { text: "Her name is Liesel. Seven summers old, freckles like spilt cinnamon, and never, ever still.", expr: "neutral" },
          { text: "She wears a red ribbon. It was her grandmother's. She'd sooner lose a shoe than that ribbon.", expr: "worried" },
        ],
        choices: [
          { id: "brave", label: "Children are tougher than they look.", say: "Children are tougher than they look. She'll be holding on.", next: "brave" },
          { id: "before", label: "Has she run off before?", next: "before" },
        ],
      },
      brave: {
        lines: [
          { text: "...She is. She is. She fought off the Kessler dog with a stick last spring.", expr: "happy" },
          { text: "But a stick won't help her in the dark. Nothing helps in the dark.", expr: "worried" },
        ],
      },
      before: {
        lines: [
          { text: "Once. She followed a fox kit halfway to the old mill and came back at supper, proud as a knight.", expr: "neutral" },
          { text: "But it's been hours this time. Hours. She knows to be home before the lamps.", expr: "worried" },
        ],
      },
      seen: {
        lines: [
          { text: "By the wash-stones at the edge of {region}, near dusk. She was chasing something. A white fox, she said.", expr: "worried" },
          { text: "I turned to wring out a sheet, and when I looked back there was only her basket.", expr: "worried" },
        ],
      },
      danger: {
        lines: [
          { text: "The woods past the fields swallow people. Wolves, the hunters say. The old ones say things that wear the shapes of wolves.", expr: "grim" },
          { text: "Last winter the Haller boy went in. They found his boots. Only his boots.", expr: "worried" },
        ],
      },
      reward: {
        lines: [
          { text: "I— I'm a baker, not a lady of the manor. But the whole street pooled what they had.", expr: "worried" },
          { text: "They promised this: {reward}. It's yours, every scrap of it, if you bring her home.", expr: "neutral" },
        ],
      },
    },
    hubReturn: [
      { text: "Please... is there anything else you need to know?", expr: "worried" },
      { text: "Every moment we stand here, she's further away.", expr: "worried" },
    ],
    onAccept: [
      { text: "Thank you. Thank you. Take this bread. Go now, before the light dies and the woods wake up.", expr: "happy" },
    ],
    onDecline: [
      { text: "...I see. Then I'll go myself, lantern or no lantern.", expr: "grim" },
      { speaker: "narrator", text: "She turns away, clutching the empty basket to her chest." },
    ],
    clueIntro: "Wait. Something small and bright, caught in the brambles...",
    clueOutro: "Liesel came this way. If I'm reading the signs right, the trail bends toward the {next}.",
    completion: {
      speaker: "daughter",
      lines: [
        { speaker: "narrator", text: "{final}" },
        { text: "You came. The fox... it wasn't a fox. It stood up and looked at me, and then it smiled.", expr: "happy" },
        { text: "Please don't let go of my hand. Not until we can see the lamps.", expr: "neutral" },
      ],
    },
  },

  "missing-scout": {
    templateId: "missing-scout",
    giver: "captain",
    greeting: [
      { speaker: "narrator", text: "A broad-shouldered man in a dented gorget stands over a map pinned with knives. Half the map has been burned away." },
      { text: "You. You've the look of someone who doesn't get lost. Captain Hadrik Thorne, watch of {region}.", expr: "grim" },
      { text: "{giver}", expr: "neutral" },
    ],
    hub: [
      { id: "about", label: "Tell me about the scout.", next: "about" },
      { id: "seen", label: "Where was she headed?", next: "seen" },
      { id: "danger", label: "Any dangers?", next: "danger" },
      { id: "reward", label: "What's the pay?", say: "Tracking isn't free, Captain. What's the pay?", next: "reward" },
      ACCEPT_LABEL("I'll find your scout."),
      DECLINE_LABEL("Not my fight."),
    ],
    nodes: {
      about: {
        lines: [
          { text: "Ysolde. Best tracker I've trained, and I've trained a hundred.", expr: "neutral" },
          { text: "Sent her past the watch fires three nights back to read the land. Due by dawn. She has never once been late.", expr: "grim" },
        ],
        choices: [
          { id: "blame", label: "You blame yourself.", next: "blame" },
          { id: "alive", label: "She may still be alive.", say: "She sounds capable. She may still be alive.", next: "alive" },
        ],
      },
      blame: {
        lines: [
          { text: "...I gave the order. Whose fault would you call it?", expr: "grim" },
          { text: "Don't look at me like that. Pity won't find her. You might.", expr: "neutral" },
        ],
      },
      alive: {
        lines: [
          { text: "Capable doesn't stop an arrow.", expr: "grim" },
          { text: "But aye. If anyone could hold on out there, it's her.", expr: "neutral" },
        ],
      },
      seen: {
        lines: [
          { text: "Beyond the outer fires. Past that, my maps go blank and so do my men.", expr: "neutral" },
          { text: "She carries signal flags. Red over white means 'follow me'. If she could leave a mark, she left one.", expr: "neutral" },
        ],
      },
      danger: {
        lines: [
          { text: "Bandits. Beasts. Weather that'll kill you slower than either.", expr: "grim" },
          { text: "Don't play the hero. Find her, signal, come back. That's the job.", expr: "grim" },
        ],
      },
      reward: {
        lines: [
          { text: "Pay. Of course.", expr: "grim" },
          { text: "The watch stores aren't deep, but I'll see you right: {reward}. My word on it, and my word holds.", expr: "neutral" },
        ],
      },
    },
    hubReturn: [
      { text: "Anything else? Daylight's burning.", expr: "neutral" },
      { text: "Well? I'm not paying you to stand in my tent.", expr: "grim" },
    ],
    onAccept: [
      { text: "Good. Take the north path, the fires burn brightest there. And {role}... bring her back breathing.", expr: "happy" },
    ],
    onDecline: [
      { text: "Then you're no use to me. Clear off my map table.", expr: "grim" },
    ],
    clueIntro: "Red cloth, snagged on a branch at shoulder height. Deliberate.",
    clueOutro: "Red over white: follow me. Ysolde left this. The trail runs on toward the {next}.",
    completion: {
      speaker: "scout",
      lines: [
        { speaker: "narrator", text: "{final}" },
        { text: "Took you long enough. ...Sorry. Gods, sorry. I thought nobody would come.", expr: "worried" },
        { text: "Tell the captain I read the land. And tell him... there are fires out there that aren't ours.", expr: "happy" },
      ],
    },
  },

  "lost-relic": {
    templateId: "lost-relic",
    giver: "acolyte",
    greeting: [
      { speaker: "narrator", text: "A young acolyte in ink-stained robes hurries from the chapel shadows, glancing over his shoulder at every sound." },
      { text: "P-pardon me. You have the look of someone who has seen bad things. I'm Brother Osric, of the chapel in {region}. Something terrible has happened.", expr: "worried" },
      { text: "{giver}", expr: "worried" },
    ],
    hub: [
      { id: "about", label: "What relic?", next: "about" },
      { id: "seen", label: "Who would steal it?", next: "seen" },
      { id: "danger", label: "Any dangers?", next: "danger" },
      { id: "reward", label: "Is there a reward?", say: "Holy errands still cost. Is there a reward?", next: "reward" },
      ACCEPT_LABEL("Consider it recovered."),
      DECLINE_LABEL("Find someone else."),
    ],
    nodes: {
      about: {
        lines: [
          { text: "The Ember Reliquary! A palm-sized casket of gold holding a cinder from the First Hearth. It keeps the winter from our bones, they say.", expr: "neutral" },
          { text: "It has sat on that altar for three hundred and twelve years. And it vanished on my watch. Mine!", expr: "worried" },
        ],
        choices: [
          { id: "power", label: "Does the cinder do anything?", next: "power" },
          { id: "calm", label: "Calm down. Breathe.", next: "calm" },
        ],
      },
      power: {
        lines: [
          { text: "Scripture says it glows when evil draws near.", expr: "neutral" },
          { text: "It has been dark for a century. Last night, before it vanished, it was burning so brightly I couldn't look at it.", expr: "happy" },
        ],
      },
      calm: {
        lines: [
          { text: "Breathing. Yes. I am... breathing. Thank you.", expr: "neutral" },
          { text: "The High Prior returns in a week. He has had acolytes flogged for spilling candle wax.", expr: "worried" },
        ],
      },
      seen: {
        lines: [
          { text: "The door was barred from within, and yet the altar was bare at matins. There was dust, golden dust, trailing to the window.", expr: "worried" },
          { text: "Thieves who climb very well? Or something that does not need doors at all.", expr: "grim" },
        ],
      },
      danger: {
        lines: [
          { text: "If the thieves are men, they carry knives. If they are not men... well.", expr: "grim" },
          { text: "The Reliquary can defend itself, a little. Please don't drop it.", expr: "worried" },
        ],
      },
      reward: {
        lines: [
          { text: "Oh! Yes, yes, of course. The chapel is not ungrateful.", expr: "worried" },
          { text: "The coffers authorise— that is, I authorise— {reward}. Blessed, naturally. At no extra cost.", expr: "happy" },
        ],
      },
    },
    hubReturn: [
      { text: "Is there, ah, anything else? I have a list. Several lists.", expr: "neutral" },
      { text: "Please, the Prior— any other questions? Quickly?", expr: "worried" },
    ],
    onAccept: [
      { text: "Bless you. Bless you. I'll keep a candle lit for you in the crypt. May it guide you home.", expr: "happy" },
    ],
    onDecline: [
      { text: "O-of course. I will pray, then. I have been praying all night. No one has answered yet.", expr: "worried" },
    ],
    clueIntro: "Gold dust glittering on the stones. And here, a clasp, snapped clean off.",
    clueOutro: "Whoever carried the Reliquary passed this way in a hurry. The trail leads on toward the {next}.",
    completion: {
      speaker: "acolyte",
      lines: [
        { speaker: "narrator", text: "{final}" },
        { text: "You found it. It's warm. It's never been warm in my lifetime. Something out there woke it.", expr: "happy" },
        { text: "Keep your blade close, friend. A relic that wakes means something worse is waking too.", expr: "happy" },
      ],
    },
  },

  "goblin-camp": {
    templateId: "goblin-camp",
    giver: "quartermaster",
    greeting: [
      { speaker: "narrator", text: "A scarred woman with a quill behind one ear slams a ledger shut. Half the shelves behind her are bare, and the rest are bloodstained." },
      { text: "If you're here to buy, we're short. If you're here to steal, get in line behind the goblins.", expr: "grim" },
      { text: "Brunhild Kask. I run the stores in {region}. {giver}", expr: "grim" },
    ],
    hub: [
      { id: "about", label: "What have they taken?", next: "about" },
      { id: "seen", label: "Where do they come from?", next: "seen" },
      { id: "danger", label: "How many goblins?", next: "danger" },
      { id: "reward", label: "What do I get?", say: "Goblin-hunting's dirty work. What do I get?", next: "reward" },
      ACCEPT_LABEL("Consider the raids over."),
      DECLINE_LABEL("Not worth my time."),
    ],
    nodes: {
      about: {
        lines: [
          { text: "Forty sacks of barley. Six wheels of cheese. And Tomas, the night watchman. They took him too.", expr: "grim" },
          { text: "We found his lantern in the mud. Nothing else.", expr: "grim" },
        ],
        choices: [
          { id: "ladle", label: "Tomas?", next: "ladle" },
          { id: "guards", label: "Why not hire guards?", next: "guards" },
        ],
      },
      ladle: {
        lines: [
          { text: "My sister's boy. Nineteen. Wanted to be a soldier.", expr: "neutral" },
          { text: "I've written his name in the ledger, under losses. My hand wouldn't stop shaking.", expr: "happy" },
        ],
      },
      guards: {
        lines: [
          { text: "With what? They stole the coin-box too.", expr: "grim" },
          { text: "Which is why I'm talking to you, and not to someone with a nice uniform.", expr: "neutral" },
        ],
      },
      seen: {
        lines: [
          { text: "They come at night and leave a mess you could track blindfolded. Ash, bones, those ugly little arrows.", expr: "neutral" },
          { text: "Follow the stink. That's all the scouting you'll need.", expr: "grim" },
        ],
      },
      danger: {
        lines: [
          { text: "Enough to drag a grown man screaming into the dark. So: more than three, fewer than an army.", expr: "neutral" },
          { text: "They're cowards in daylight. Push hard and they'll scatter like hens.", expr: "grim" },
        ],
      },
      reward: {
        lines: [
          { text: "Finally, someone who speaks my language.", expr: "happy" },
          { text: "Ledger says: {reward}. Signed, stamped, mine to give. Bring me peace and it's yours.", expr: "neutral" },
        ],
      },
    },
    hubReturn: [
      { text: "Anything else, or are we done gossiping?", expr: "neutral" },
      { text: "Ask fast. Goblins don't wait and neither do I.", expr: "grim" },
    ],
    onAccept: [
      { text: "Good. Make them remember why they feared the daylight. Go.", expr: "happy" },
    ],
    onDecline: [
      { text: "Fine. I'll write you down under 'useless'. Small handwriting. Lots of company.", expr: "grim" },
    ],
    clueIntro: "Fresh ash. Crude arrows. Bones gnawed down to the marrow. Charming.",
    clueOutro: "The raiders came through here, and not quietly. Their route runs toward the {next}.",
    completion: {
      speaker: "quartermaster",
      lines: [
        { speaker: "narrator", text: "{final}" },
        { text: "Scattered. Good. Let them run, and let them carry the fear with them.", expr: "happy" },
        { text: "I'm writing it down: 'Raids ended. Debt owed.' In ink. I pay my debts.", expr: "happy" },
      ],
    },
  },

  "haunted-shrine": {
    templateId: "haunted-shrine",
    giver: "keeper",
    greeting: [
      { speaker: "narrator", text: "An old man with a guttering lantern and a beard like hoarfrost shuffles out from between the standing stones. He does not look back at them." },
      { text: "Softly, softly... they're listening. I am Selwyn. I have kept the stones of {region} for sixty winters.", expr: "worried" },
      { text: "{giver}", expr: "worried" },
    ],
    hub: [
      { id: "about", label: "What kind of lights?", next: "about" },
      { id: "seen", label: "When did it start?", next: "seen" },
      { id: "danger", label: "Is it dangerous?", next: "danger" },
      { id: "reward", label: "Will I be rewarded?", say: "Forgive me, but ghosts are hard work. Will I be rewarded?", next: "reward" },
      ACCEPT_LABEL("I'll see what troubles them."),
      DECLINE_LABEL("I don't meddle with ghosts."),
    ],
    nodes: {
      about: {
        lines: [
          { text: "Pale, like moonlight drowned in milk. They circle at dusk, three times, then drift away. Always the same way.", expr: "neutral" },
          { text: "The old texts call them the remembering dead. They do not wander without reason.", expr: "grim" },
        ],
        choices: [
          { id: "follow", label: "Have you followed them?", next: "follow" },
          { id: "want", label: "What do the spirits want?", next: "want" },
        ],
      },
      follow: {
        lines: [
          { text: "Once. Forty years ago. I came back three days later with no memory of the walk.", expr: "happy" },
          { text: "And I confess... I am afraid of what I would find.", expr: "worried" },
        ],
      },
      want: {
        lines: [
          { text: "Something was forgotten. Spirits remember what the living don't.", expr: "grim" },
          { text: "That is their burden. Perhaps you can lighten it.", expr: "neutral" },
        ],
      },
      seen: {
        lines: [
          { text: "At the last new moon. The rooks left the yews that night, every one.", expr: "worried" },
          { text: "And the well water has tasted of iron ever since.", expr: "grim" },
        ],
      },
      danger: {
        lines: [
          { text: "To the faithless, yes. To the careless, certainly.", expr: "grim" },
          { text: "Speak no lies near the stones. And if they call your name... do not answer.", expr: "worried" },
        ],
      },
      reward: {
        lines: [
          { text: "The shrine is poor, but the spirits are not ungrateful, and neither am I.", expr: "neutral" },
          { text: "I can offer you this: {reward}. And an old man's prayers, for what they're worth.", expr: "neutral" },
        ],
      },
    },
    hubReturn: [
      { text: "Is there more you would ask of an old man?", expr: "neutral" },
      { text: "Mm. The lights will rise again at dusk. What else?", expr: "worried" },
    ],
    onAccept: [
      { text: "Bless you. Walk gently, and carry a pinch of salt. Not for them, for your courage.", expr: "happy" },
    ],
    onDecline: [
      { text: "Wise, perhaps. Wiser than me. I'll light another candle and pray it is enough.", expr: "worried" },
    ],
    clueIntro: "The lights... they're not wandering. They're settling on the stones in a line.",
    clueOutro: "A path, drawn in ghostlight across the old stones. It points toward the {next}.",
    completion: {
      speaker: "keeper",
      lines: [
        { speaker: "narrator", text: "{final}" },
        { text: "The stones are quiet... and I can hear the rooks again.", expr: "happy" },
        { text: "Whatever you said to them, they heard. Sixty winters, and I've never seen them rest so peacefully.", expr: "happy" },
      ],
    },
  },
};

/** Generic tree for any template that doesn't have hand-written dialogue. */
export const GENERIC_DIALOGUE: QuestDialogueTree = {
  templateId: "generic",
  giver: "elder",
  greeting: [
    { speaker: "narrator", text: "A weathered warden in a travel-stained cloak raises a hand in greeting." },
    { text: "Well met, {role}. Aldous, warden of {region}. I've need of someone with your look about them.", expr: "neutral" },
    { text: "{giver}", expr: "worried" },
  ],
  hub: [
    { id: "about", label: "Tell me more.", next: "about" },
    { id: "danger", label: "Any dangers?", next: "danger" },
    { id: "reward", label: "What's in it for me?", next: "reward" },
    ACCEPT_LABEL("I'll do it."),
    DECLINE_LABEL("Not today."),
  ],
  nodes: {
    about: { lines: [{ text: "It's called '{title}' in my book of troubles. The details are as I said; the rest you'll learn on the road.", expr: "neutral" }] },
    danger: { lines: [{ text: "The wilds are never safe. Keep your blade loose and your wits looser.", expr: "grim" }] },
    reward: { lines: [{ text: "The settlement offers {reward}. Fair pay for fair work.", expr: "neutral" }] },
  },
  hubReturn: [{ text: "Anything else, friend?", expr: "neutral" }],
  onAccept: [{ text: "Good. The road awaits. Go well.", expr: "happy" }],
  onDecline: [{ text: "No shame in it. Safe travels.", expr: "neutral" }],
  clueIntro: "Hold on. This is something.",
  clueOutro: "The trail leads on toward the {next}.",
  completion: {
    speaker: "elder",
    lines: [
      { speaker: "narrator", text: "{final}" },
      { text: "Word travels fast. You've done right by us, friend.", expr: "happy" },
    ],
  },
};

export function getQuestDialogue(templateId: string | undefined | null): QuestDialogueTree {
  return (templateId && QUEST_DIALOGUES[templateId]) || GENERIC_DIALOGUE;
}

// ─────────────────────────────────────────────────────────────────────────────
// Old Mother Wren (the wandering old lady)
// ─────────────────────────────────────────────────────────────────────────────

export const CRONE_ARRIVAL: DialogueLine[] = [
  { speaker: "narrator", text: "A hunched figure sits by the roadside, hood drawn low. Two pinpricks of light watch you from its depths." },
  { text: "Mm. Footsteps with a story in them. Sit, child, sit. Old Mother Wren reads the roads, for a price.", expr: "neutral" },
  { text: "One breath of your strength, and I'll tell you what the bones whisper.", expr: "happy" },
];

export const CRONE_HINT_INTROS: DialogueLine[][] = [
  [
    { speaker: "narrator", text: "Old Mother Wren rattles a pouch of knucklebones and spills them across the dirt." },
    { text: "Ahh. There. Do you see it? No? Of course not.", expr: "happy" },
  ],
  [
    { speaker: "narrator", text: "The crone breathes on a cracked hand-mirror and peers into the fog of it." },
    { text: "Hush now. The glass is shy.", expr: "neutral" },
  ],
  [
    { speaker: "narrator", text: "She draws a crooked line in the ash with one long fingernail, then another, and hums." },
    { text: "The roads are talking tonight, child. Listen.", expr: "neutral" },
  ],
];

export const CRONE_OUTROS: DialogueLine[] = [
  { text: "Go now. And don't thank me. Thanks are heavy, and I travel light.", expr: "happy" },
  { text: "The roads remember those who listen, child.", expr: "neutral" },
  { text: "Mind the fourth step. There is always a fourth step.", expr: "grim" },
  { text: "Heh. We'll meet again. I always know where.", expr: "happy" },
];

export const CRONE_ARRIVAL_MESSAGE_MARKER = "is here. Speak or ignore";

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

export interface TokenContext {
  region?: string;
  giver?: string;
  reward?: string;
  title?: string;
  hero?: string;
  role?: string;
  final?: string;
  next?: string;
}

export function fillTokens(text: string, ctx: TokenContext): string {
  return text.replace(/\{(region|giver|reward|title|hero|role|final|next)\}/g, (_m, key: keyof TokenContext) => {
    const v = ctx[key];
    if (v) return v;
    if (key === "role") return "traveller";
    if (key === "region") return "these parts";
    return "";
  });
}

export function pickRandom<T>(list: T[]): T {
  return list[Math.floor(Math.random() * list.length)];
}
