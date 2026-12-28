# The world

**World** in the sidebar: the active subject's world, to walk around in, in third person. While you are in it
ComfyUI is stopped and nothing is drawn (`src/lib/drawingGate.ts`): the graphics card is the game's. A picture it is
in the middle of has 12 seconds to be finished, or is drawn again after you leave. One you started yourself is left
running, and asked to give its memory back. It
opens in the **city** (a demo); **Countryside** switches to the open land, and the choice is kept.

## The city

Seven kinds, chosen from the subject (`src/lib/world/city/styles.ts`):

| City | Subjects |
|---|---|
| Neon metropolis | Japanese, Chinese, Korean |
| Grand boulevards | European languages; history, law, philosophy, literature, art |
| Desert skyline | Arabic, Hindi |
| Science city | Physics, mathematics, programming, engineering |
| Garden city | Biology, medicine, chemistry, the environment |
| Financial district | Economics, business, accounting, statistics |
| Metropolis | Anything else |

A language wins; otherwise the words of the subject's name count most, then its description and
topics. The shop signs are in the language being learned, the big screens show the topics, and
each topic (up to eight) has a district with a landmark, where one of your companions waits.
The four that come with the app stand there in 3D (see [Companions in 3D](#companions-in-3d)), the ones
you made as their picture; one walks with you only when you ask her to hang out (from the phone).

| Key | |
|---|---|
| W A S D or the arrows | Jog, or walk |
| C | Walk instead of jogging, and back (also the **Jogging** button at the top) |
| Shift | Sprint |
| Space | Jump |
| Drag | Look around, also up at the towers |
| Wheel | Closer or further |
| M | The map (see [The map](#the-map)) |
| P | Your phone (see [The phone](#the-phone)) |
| T | Sunset, night, day |
| E | Do what's shown (talk, pick up, buy, sit, knock, go in...); 1 to 4 the other things |
| U · Q · F · G | With what you hold: use it (drink, eat, read), put it down, throw it, give it to whoever is near |
| V | Wave |

**Voices** (at the top) turns the people's voices on or off; off, their words still show over their
heads. What is planned is in the
[README](../README.md#the-3d-world).

## Playing in the city

Anyone and anything in the street can be dealt with: **E** does what the prompt at the bottom
shows, **1** to **4** the other things; what you hold shows there too.

| Near | What you can do |
|---|---|
| A companion | Her menu: chat with her, ask if she needs anything (her quest), or what her quest needs now: give her the drink, tell her how it went, be quizzed |
| Anyone | Talk (see [The people](#the-people)); give them what you hold; offer to carry their load if it's heavy; pet their dog |
| Anything on the ground | Pick it up (it may be someone's: they'll want it back), kick it |
| A vending machine | Buy a drink (in the language, 5 shards): it's in your hand; drink it (U) to run faster for a minute, or give it away. Kick it: now and then a can drops out |
| A kiosk | Food, a newspaper, flowers, a drink |
| A bin | Throw away what you hold; kick it over (and see who minds) |
| A bench | Sit down; E or a step stands you up |
| A door | Knock: whoever lives there, if in, comes to the door; someone who likes you asks you in (see [Inside](#inside)) |
| A café, a restaurant, a shop (at its sign) | Go in (see [Inside](#inside)) |
| The hospital, the police station, a station | Go in |
| A bus stop | Wait: the bus comes and takes you (and whoever waits) to a district |
| A train station | Take the train: a ticket (3 shards) to one of the other three stations, after a short wait |
| Your cab, at the kerb | Get in: it drives you where you asked, and you pay the fare |
| The fountain | Toss a coin in and make a wish |
| A tree, a lamp, a parked car, a traffic light | Shake it, kick it, look at it |
| A shop sign (facing it) | What it says and means; **Add to my deck** makes it a card |

**Quests.** Each companion waiting in a district has an errand: bring her a drink, go and ask
three people in another district, read three shop signs, or answer three questions from your
deck. The active quest and what to do next are at the top left; a column of light, and a
diamond on the map, show where to go. Done, it pays XP and shards and brings you closer to
her. One quest at a time; they are kept per subject (`settings.world.quests`). The quests are
in the language being learned, text and buttons alike: what she says of her quest (its title,
how she asks, her thanks), what to do next at the top left, the offer with its reward and
**Accept** / **Not now**, her menu (**Need anything?**, **Give her the drink**, **Quiz me**,
**Chat with …**) and her quiz. The reading and meaning are on hover, and under the longer lines
as the stories' かな / EN buttons say (`src/lib/world/questLines.ts`; Japanese, Chinese, Korean,
Spanish, French, German, English otherwise). The "Quest done" notification, outside the city,
stays in English.
The rules are `src/lib/world/quests.ts`, what the city says `src/lib/world/city/encounters.ts`
(both tested), the game's side `src/features/world/city/Play.tsx`.

**Where you left off.** Leaving the World page (and every 15 seconds) keeps where you stand and
which way you face, per subject and city (`settings.world.positions`, `src/lib/world/city/spot.ts`);
you start there next time, without the flight in. Another city (New world) starts at the square.

## The map

**M** (or **Map**) opens the map, drawn like a phone's: the wheel zooms about the pointer, a drag
moves it, **+**, **−** and the target button zoom and go back to you. It shows the buildings
(the famous ones gold), the parks, the river and its bridges, the railway's loop, and every
street's name. The streets are named in the language, with the reading and the meaning
(桜大通り, さくらおおどおり, Cherry Avenue: avenues from north to south, streets from east to
west), the same for the same city; where you are is written in the corner.

- **Famous places**, named in the language: the tower in the middle (中央タワー), each district's
  landmark after its topic (敬語の門, The 敬語 Gate), the six tallest towers (さくらタワー,
  Sakura Tower), the hospital, the police station and the four train stations.
- **Icons** for bus stops, stations, the hospital, the police, cafés, shops and food (named by
  their sign), kiosks, parks, vending machines (zoomed in), and your companions in the districts.
  The further in, the more show, with their names.
- **Click a place** for its name (in the language, its reading and meaning) and how far it is:
  **Set as destination** puts the beacon (the column of light) there, with a red pin on the maps;
  arriving clears it. **Call a cab** sends for one (see the phone). A district can still be gone
  to at once, from the list or its card.
- **Search** finds places by name, in English or in the language, and by its reading (katakana
  or hiragana alike, without tone marks): 病院, びょういん, hospital.

The minimap turns with the view (where you look is up, the N shows north), with what is near,
the names of the streets round you, and the street you are on under it; an arrow at its edge
points to the destination when it is further. Near a famous building, its nameplate hangs in
the street like a sign: the name, its reading, its meaning (the nearest three).

## The phone

**P** (or **Phone**) takes out your phone:

- **Map**: the big map.
- **Cab**: where to, by name (search) or on the map, or a famous place or district. A yellow taxi
  with its roof sign (and its cabbie at the wheel) pulls up at the kerb of the street you are on,
  on your side, and honks; **E** gets in. It costs 4 shards and 1 more for every 60 m; **Cancel**
  if you change your mind. You sit in the back, and it drives you there through the streets, the
  camera following: in its lane, round the corners, stopping at red and behind the car ahead,
  never turning round at a crossing (`src/lib/world/city/cab.ts`, tested). A long ride goes
  faster, and a very long one skips its middle in a fade; **E** skips to the end. It stops at the
  kerb by the place, and you get out on the pavement, facing it.
- **Contacts**: your companions, and the people of the city who gave you their number (by name
  once you know it). **Call** rings them: they pick up or not, by how busy they are (at work, late
  at night) and how much they like you. On the phone they speak the language (もしもし？), and
  with the language model you can say anything: they answer as who they are (a person by their
  life, temper and what they remember of you; a companion by her persona), and may agree to come.
  Their lines can go into your deck.
- **Hang out** (from a call, or the contacts): whoever says yes comes to you. Someone of the town
  comes by bus, gets off round the corner and walks up ("お待たせ！"); **E** answers them. They
  walk with you a while. A companion appears beside you and walks with you until you say goodbye
  (**Goodbye**, or a number key when she is near). Companions don't otherwise follow you.
  At the top, **A café** or **The park** sets the nearest as the destination; there, **E** goes in
  together, for a short chat there. If they lose you (a cab, a train), they go on their way.
- **Messages**: today's texts from your contacts (コーヒーでも飲まない？, Want to get coffee?), in
  the language with the reading and meaning; **Sure, let's meet** is a hang-out.

The rules (fares, where the cab stops, who is in the contacts, who picks up, what is said on the
phone and in texts, the call's prompt) are `src/lib/world/city/phone.ts`; the names and the
search `src/lib/world/city/names.ts` (both tested). The map is
`src/features/world/city/CityMap.tsx`, the phone `Phone.tsx`, and what they add to the scene
(the nameplates, the cab, a companion with you, what E does at a station or the cab)
`extras.ts`. The train's dialog is in `Play.tsx`.

## The people

About 200 people live in the city, each someone: a name in the language (田中健二, read
たなかけんじ), an age, a life (office workers, students, old people, parents with their
children, dog walkers, couriers, tourists, travellers, shoppers, joggers, friends out
together, street cleaners), a temper (warm or curt, trusting or wary, proud, tidy or careless,
talkative, always in a hurry), how well they know the city, how much they can carry, and a
voice. Nothing that happens to them is a scripted scene: it comes from who they are, what
they have, and what happens around them, the player included.

- **In the cars.** Every car in the traffic has its driver, seen through the glass with their
  hands on the wheel, now and then a passenger; the buses have a few aboard, looking out of the
  window now and then. Someone who drives off in their parked car is at its wheel as it goes
  (`riders.ts`, drawn only near the camera).
- **Their day.** Needs (thirst, hunger, rest, company, errands, work, home) send them
  somewhere: a vending machine, a kiosk, a shop, a café, a bench, the park, their work, home,
  the bus stop, their car. They walk the pavements and wait at the crossings for their green,
  go in and come out, and use things: a drink is bought, drunk, and the can binned (or dropped
  where they stand, by the careless); shopping goes in a bag; a parcel is delivered; luggage
  goes in the boot and the car drives off. At night most go home.
- **What they carry weighs.** Too much for them and they slow down, stop to rest, sigh; heavy
  things slip. A bag that falls spills. Whoever notices (at once, or later if they're in a
  hurry) goes back for it and picks it up, one thing at a time; someone kind who sees it may
  pick it up and bring it back to them. Lost in a strange city, they stop and look about, then
  ask someone the way.
- **They see what happens.** Something of theirs picked up, rubbish dropped, a bump, something
  thrown at someone, a machine kicked, someone in the road, a wave, a knock at their door, being
  followed about. Each reacts as who they are (`react.ts`): a word, a look, a wave back, going
  up to whoever did it (to ask for their things back, to tell them off, or for a chat), keeping
  away, chasing after them. The tidy pick up rubbish; cleaners come for it.
- **Their habits.** Phone calls, chats with whoever walks with them, a hello to neighbours and
  colleagues they meet (they stop for a word), a look at the phone or the watch, a stretch, a
  yawn late at night, a look at whoever lingers close (the wary look away), personal space.
  Moods, that what happens to them moves.
- **What they say** shows over their heads (their reading and meaning when you are close), and
  with the voice model is spoken from where they stand, moving as they walk past. Footsteps, the
  sounds of things (a horn when you stand in the road, a clang, a knock), and the street behind.
- **Talking to them.** E stops them, or answers someone who came up to you. They open as they
  would: busy and walking on, wary, glad to see you, or with what they came to ask. The choices
  fit the moment (what they asked, what you hold, a heavy load, a dog), each said in the
  language; anything else, type it: the language model answers in their character, knowing
  what they saw you do, and what you say can change what they do (walk with you, go elsewhere,
  sit down, give you something, take what you hold out, leave). Their lines can go into your
  deck.
- **They remember you**, and what you tend to do shapes the city. Everything you do is counted
  (`tendencies.ts`), overall and by district, and makes a name for you: kind, mischievous,
  sociable, lively, curious, generous. Strangers take you by it; what happens around you is
  chosen by it (`director.ts`): known to help, people who struggle ask you for a hand and the
  lost ask you the way; known to give, people ask you for things; sociable, talkers come up
  for a chat; mischievous, people keep their distance and the proud come to tell you off; and
  where you like to linger, a regular turns up and recognises you. Old deeds fade.
- **Helping is a task.** Agree to show someone the way, carry their things, or give back what you
  picked up for them, and it shows at the top left, in the language (with its meaning under it),
  with the beacon showing where. Talk to them again to stop ("Part ways here"): whoever walks
  with you stops. Picking up what someone just dropped is helping; picking up what isn't yours
  where its owner can't see is taking it.
- **Their numbers.** Ask for someone's number (once you know their name), or ask for it in your
  own words: they give it the more they know and like you, the more you've helped them and the
  more time you've spent around them. Who gave you their number is in your phone's contacts.
- **Consequences.** Police officers patrol. What people see you do (hitting someone with
  something thrown, taking their things, kicking machines, running into people, standing in the
  road) makes the police want a word; it cools down with time. An officer comes up to you: say
  sorry (a warning, the first time), pay the fine, or give back what isn't yours. Walk off and
  they come after you; caught, you spend a while at the police station, fined. Step out in
  front of a car going too fast to stop and you wake up at the hospital, with a bill. The
  hospital, the police station and the train stations are named in the language (`civic.ts`).
- **Fights and pockets.** R punches whoever is right in front of you: they may be knocked down,
  and, as who they are, fight back, run and cry for help, or shout; whoever sees it tells you to
  stop, flees or calls the police, and an officer who sees it comes for you. From behind someone,
  "Pick the pocket of…" may get you their shards (best while they're busy); they notice later, or
  catch you at it ("Thief!"). You have health (shown when hurt); knocked out, you wake up at the
  hospital.
- **Imagine** (at the top): the language model also proposes, now and then, something that
  happens with someone nearby, in a small language of steps (go somewhere, come up to you and
  say something, ask for something, drop what they hold, give it to you...), checked against
  the world before it's done; a line at the top says what it set going. It runs soon after you
  arrive, then every minute, when the language model is free. Off, the rules alone decide.

The people are `src/lib/world/city/people/` (pure and tested): who they are (`persona.ts`),
the pavements and crossings (`paths.ts`), where they go (`places.ts`), the city's things
(`things.ts`), their day and everything they do (`town.ts`), how they take what happens
(`react.ts`), the player's name in the city (`tendencies.ts`), what happens next
(`director.ts`), what can be done with what (`verbs.ts`), what they say (`lines.ts`: Japanese,
Chinese, Korean, Spanish, French, German, English otherwise) and talking with them
(`talk.ts`). Drawn by `src/features/world/city/people.ts`, heard through `sound.ts` (see "How
the city is heard" below), their words over them by `bubbles.ts`, and the conversation is
`Talk.tsx`. What they remember and what you
tend to do are kept per subject (`settings.world.people`, `settings.world.tendencies`).

**How the city is heard.** Through the backend, like every other sound of the app
(`src-tauri/src/city_sound.rs`, rodio), not the webview: WebKitGTK's Web Audio needs GStreamer
plugins (an audio sink, `audioconvert`, `audioresample`, and `wavparse` to decode a WAV) that the
AppImage doesn't bundle (`bundleMediaFramework` is off) and many systems don't have, so it
stayed silent. `sound.ts` has each line made first (`prepare_speech`, nearest voices first, two
at a time; too late or too far and it is dropped), then `city_say` plays it where its speaker
is; `city_sound_update` (at most 15 times a second) moves the listener (the camera) and the
voices as people walk; `city_footstep` and `city_effect` play sounds made in Rust;
`city_sound_hush` stops the voices and `city_sound_stop` everything, on leaving the page. Each
sound is mono, panned by equal power with a left and a right gain, a little quieter behind,
and fades with distance like Web Audio's `inverse` model. At most 4 voices, 8 footsteps and 6
noises play at once; the player's voice volume applies to all of it. In a browser (the dev lab)
Web Audio is the fallback. Voices need the voice model (Settings > Models > Voices); without it
the Voices button's tooltip says so, and people's words only show over them.

## Inside

**E** at the door of a café, a restaurant or a shop (where its sign is), of the hospital, the
police station or a station (**Go into ...**) takes you in. Homes stay closed, unless someone who
lives there likes you: knock, and if they are in and fond enough of you (how much they like you is
1.5 or more, out of 3), they say so in the language (あ、あなたでしたか！どうぞ、上がってください。)
and ask you in; they wait for you by the door, then go about their home.

- **The rooms.** One for each kind, built once and kept: a café with its tables and counter (and
  the coffee machine), a restaurant, a shop with its shelves and fridges and the till by the door,
  the police station's front desk, the hospital's reception with its beds and benches, a
  station's ticket hall (the ticket office, the machines, the gates), and a home (the sofa, the
  kitchen, a table, the bed). Only who is there and the name change: the board over the counter
  has the place's name in the language, its reading and meaning, and at a café or a restaurant
  what it sells.
- **Who is inside** is the town's: whoever's errand has them go into that place (a drink, a meal,
  shopping, work, home) is there, at a table with their coffee or their plate, queueing at the
  counter, or browsing the shelves, in the same seat while they stay; whoever comes in while you
  are there walks in from the door, and whoever leaves is gone out into the street. **E** talks
  to them, as in the street (they stay inside, for the town). Someone works behind the counter
  (a barista, a waiter going round the tables, the shopkeeper, officers, nurses, the station's
  clerk); in the hospital and the station people who aren't of the town wait on the benches.
- **The counter.** Order at a café (コーヒー, 紅茶, ケーキ) or a restaurant, buy food, flowers or a
  newspaper at a shop's till, with what they say in the language (いらっしゃいませ！ご注文は？) and
  the names in it; paid in shards, it is in your hand. At the police station's front desk and the
  hospital's reception they ask what they can do for you; at a station's ticket office you buy a
  ticket for the train.
- **A chair, a bench, the sofa**: sit down, as on a bench in the street; **E** or a step stands you up.
- **Go out** at the door puts you back outside it, facing the street.

While you are inside, the town keeps you at the door outside (for who is near you, where you left
off, the map), and only the room is drawn: the city is hidden, and it is far cheaper (about 75
draws and 0.1M triangles against some 200 and 2M in the street). What the rooms hold, where people
sit in them, who is inside and what is sold is `src/lib/world/city/interior.ts` (tested); the
rooms, drawn far below the city with their own light, `src/features/world/city/interiorScene.ts`;
the furniture is modelled in Blender with the kit (`int_*` in `scripts/blender/world_city.py`).

## The main character

You, the same in the city and the countryside: silver hair that runs to violet, in a high
tail with a braid on each side, combed up from the nape so that the ears show, long locks before them, gold eyes, a cropped jacket with a steel-plated right shoulder over a harness, a pleated
skirt over a paler one, crossed belts with pouches, stockings and heeled boots. Her lights are cyan in
every city. Her hair and face are `scripts/blender/people/cast/hero.py`, traced from the sheet's
portrait; her clothes `people/armour.py`, in heights read off its ruler.

- **Looks** (`src/features/world/cast/material.ts`): drawn as anime, in one shader. Light and shadow
  with a clean edge, warm where skin turns away from the light, a band of light across the strands of
  the hair, a twill in the cloth close by, a rim against the sky, and an ink line in the colour of
  what it goes round. Brightness is kept between limits, so they read by day, at night and in the
  shade. The eyes, brows and mouth are drawn on the face by the shader: they blink, look where you
  look, smile and gasp, and the fringe is a little transparent before them. The cheeks are
  smooth; only the turn under the jaw is shaded (`bones`). Her stockings are sheer: the skin shows
  where you look straight at them. The lashes are modelled, and come down with the lids.
- **Eyes** (`eyes.ts`, tested): painted in layers, each at its own depth: the white with the lids' shadow,
  the iris, the light that gathers in it, the pupil, one large light and some small ones. The lights are
  loose: they stay behind as the head moves, swing past and settle, and a blink squashes them. Hers are a
  lens, wider than high, with heavy lashes; how large, how far apart and where on the face they are was
  measured from a reference (`Face` in `people/head.py`, `lens`). So is her profile: `FROM_THE_SIDE` in
  `people/cast/hero.py` is a line traced from the side, from the forehead to the chin, with the nose and lips made softer; `jaw` and
  `cheek` of her `Face` say how soon the jaw rises from the chin and how round the cheeks are.
- **Finished** (`src/features/scene3d/engine/finish.ts`, high quality only): after the scene is drawn,
  a figure's edges get a rim of light of one width, from the sun's side and fainter from the sky's, and
  the fringe casts its shadow on the face. Figures are found by their alpha, which says what each pixel
  of them is and how far (`FIGURE_ALPHA`). Then the whole picture is graded: bright things spread
  softly, shadows and lights take the hour's colours (`LOOKS` in `atmosphere.ts`), corners are darker.
- **Goes** (`locomotion.ts`, tested): a walk (1.1 m/s), a jog (3.6) and a sprint (7.6). While you
  hold a key you go where you steer at once, and a turn costs no speed. Momentum is only for letting
  go: then you run on through the slower gaits to a stand, about 1.4 m from a jog, about 5 m from a
  sprint.
- **Moves** (`figure.ts`): keyed pose by pose for each gait (`poses.ts`, tested): landing, taking the
  weight, passing, pushing off. It comes from the hips, out and up over the leg that carries; the chest
  stays square over them and the head level. Walking is an unhurried catwalk (0.9 strides a second); jogging
  (1.5) and sprinting, they lean in, with far longer strides. The elbows stay bent and by the waist, and
  from the ribs up nothing sways: the chest is brought back over the way they go at the waist. `sway` in
  `MANNERS` is how much of it each of them does. What is keyed goes through springs (`Loose` in
  `keys.ts`, tested), so that the chest, the head, the elbow and the hand come late, one after the
  other, and settle. A foot on the ground stays exactly where it is until it leaves (`feet.ts`,
  tested); the last steps of a stop go to where the body will come to rest, and the foot behind joins
  the other. Arms and legs are solved to reach (`limbs.ts`).
- **Stands** (`idle.ts`, tested): with the weight on one leg, shifting now and then to another stance
  with a small step; fingers through the hair, a look round, a stretch, a cuff put straight, up on
  the toes, a sway to a tune. Each is keyed part by part (`MOVES`), and let go of when you set off.
  Also jumping and landing, sitting, punching (R), waving (V), holding things.
- **Swings** (`springs.ts`, tested): hair, cords, coats and long skirts hang on springs. They go along
  with the body's turning, never bend further than they should, and stay out of the head and the legs (a
  skirt lies across both). The same at any frame rate.
- **Her hair** (`strands.ts`, tested) is animated lock by lock: each has bones of its own and hangs by its
  weight, stiff at the root and soft to the end, a little heavier and later than the next. They part in
  the wind and in a turn, and gather again; they go along with most of the head's bobbing, so that a run
  doesn't throw them about, and lie on the head, the body and the pack. `HAIR` in `figure.ts` says how.
- **Her skirt** (`cloth.ts`, tested) is one piece of cloth instead, from the waistband to the hem: columns
  of points held to their neighbours. It stays behind as the hips move, swirls in a turn, and the air
  sends waves round it. A leg carries it up before it gets there, and it slides off. It is cut
  close over the hips and wider to the hem, and never opens like a bell: it goes along with her bounce, what
  stands out all round is drawn in again, and only a leg lifts it further than it swings. Standing it hangs down; over a lap it lies along the thighs, and behind on the seat. The pouches hang on it.
- **What is soft** (`flesh.ts`, tested): her chest, seat and thighs swing in two layers, one bone on the
  other. The lower moves little and quickly; the upper, which is whatever stands out the most, further,
  later and for longer. `SOFT` in `figure.ts` says how much; `SOFT` in `people/armour.py` where.
- **Made** by `scripts/blender/world_character.py` (see below).

`pnpm dev`, then `/animation-lab.html?play=hero&q=high` has them alone under the city's sky, to look
at from any side: `sceneLab.set({ yaw: 0.4, distance: 4, wanted: 3.6 })`, then `wanted: 0` to see them
stop; `act: 'hair'`, `stance: 'hip'`, `hour: 'night'` (`src/dev/heroScene.ts`). `&who=rin_slang` is Rin.
`heroLab.run(60)` goes on a second without drawing it, where drawing is slow.

## Companions in 3D

Aoi, Rin, Yui and Sora are models too, after their pictures, with the main character's skeleton,
shader and movement, and each their own way of standing about (`MANNERS` in `figure.ts`). They turn to
you and wave when you come near. A model is fetched when you are within 70 m, and only moves within
45 m (`companion.ts`). A companion you made or won, who has no model, stands there as her picture.

```bash
blender -b --factory-startup --python scripts/blender/world_character.py                  # everyone
blender -b --factory-startup --python scripts/blender/world_character.py -- rin_slang     # one
```

This writes `public/world/cast/NAME/` (the mesh and its three textures) and their colours to
`src/data/cast.json`. `--shape-only` leaves the textures as they are. In `scripts/blender/people/`:
the head and face, hair, clothes (`garments.py`) and bones they share, and `cast/NAME.py` for what is
theirs. Everyone is modelled on one body, and then brought to her own proportions (`Build` in `rig.py`:
the head's and its size, how narrow at its sides, how tall, how long the legs). `heroLab.show('hair', false)` in the animation lab takes the hair off, to see the head. Another companion is another file there, by her character ID.

Hair is made in one of two ways (`hair.py`): combed as one mass that parts into locks (`comb`, the
companions), or laid lock by lock (`tress`, the main character): each thick, with an inner side in
the second colour, smaller ones leaving it, and its end turned away.

## The countryside

- **Places**: the library in the middle, where you start, and one place for each topic of the
  subject (4 to 8 in all), named after it: a village, a shrine, a tower or a camp. Roads join
  them. The place you are in is shown at the top.
- **Companions**: the one you chat with walks with you. The others you own wait at the places,
  one each; walk up to one and press **E** (or click "Talk to …") to open her chat.
- **The land**: from the subject. A Japanese subject is a cherry blossom valley; the others are
  green hills, a misty forest, a sunny coast, autumn hills or snowy peaks, by their seed.
  **New world** makes another land for the subject (the same places), and it is kept.

| Key | |
|---|---|
| W A S D or the arrows | Jog, or walk |
| C | Walk instead of jogging, and back (also the **Jogging** button at the top) |
| Shift | Sprint |
| Drag | Look around |
| Wheel | Closer or further |
| E | Talk to whoever is close |

## Performance

The frame rate, draw calls, triangles and number of things drawn are shown at the bottom left.
**Stress test** draws three times the plants (about 5,600 trees and 37,000 grass clumps) to see
what the computer can do. It uses the 3D setting of **Settings > Appearance > Summon effects**:
High has shadows and bloom; Low has neither, for weaker graphics cards. If it can't keep up, it
drops to Low by itself. Leaving the page frees everything it held on the graphics card, for the
language model.

On Linux with an NVIDIA card, if the 3D scenes fall back to 2D or the window is blank, start the
app with `WEBKIT_DISABLE_DMABUF_RENDERER=1`.

## How it is made

- `src/lib/world/`: the world from a seed, pure and tested: terrain (noise), places, roads,
  buildings, plants (`generate.ts`), walking and collisions (`movement.ts`), the six biomes and
  their colours (`biomes.ts`). The same seed gives the same world, so only the seed is kept
  (`settings.world.seeds`, by subject).
- `src/features/world/`: the page, and the countryside's three.js scene (`worldScene.ts`).
- `src/lib/world/city/`: the city from a seed, pure and tested (`styles.ts`, `plan.ts`,
  `walk.ts`, `traffic.ts`, `cab.ts`, `interior.ts`). `src/features/world/city/`: its scene, a file
  for each thing it draws (`facade`, `streets`, `signs`, `life`, `riders` (who is in the cars),
  `figures` (people drawn from the walker's parts, standing or sitting, in the world or in a
  car), `interiorScene`, `atmosphere`). The vehicles' windows (`windscreen`) are
  seen through.
- The city's kit and the main character (see [The main character](#the-main-character)) are
  modelled in Blender from code:

  ```bash
  blender -b --factory-startup --python scripts/blender/world_city.py
  blender -b --factory-startup --python scripts/blender/world_character.py
  ```
- The kit: `scripts/blender/world_assets.py` builds every tree, rock, building and prop in
  Blender, from code:

  ```bash
  blender -b --factory-startup --python scripts/blender/world_assets.py
  ```

  It writes `public/world/kit.glb` and `src/data/worldKit.json`. Faces are coloured by role
  (leaf, roof, window...) from the biome's palette, over a shade baked into each vertex.
  Companions without a 3D model are pictures standing in the world (their sprites).
