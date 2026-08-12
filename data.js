/* ============================================================
   Noha Card Deck — data
   All content extracted from the physical "Noha card deck" PDF.
   Categories, taglines, colors and every mission card verbatim.
   ============================================================ */

const CATEGORIES = {
  explore: {
    key: 'explore',
    name: 'EXPLORE',
    tagline: 'New places.\nNew energy.',
    color: '#6F7D45',        // olive green divider card
    text: '#EFE9DA',
    stamp: '#6F7D45',        // green mission stamps
    icon: 'mountain'
  },
  consume: {
    key: 'consume',
    name: 'CONSUME',
    tagline: 'Spend it.\nEnjoy it.',
    color: '#EFE9DA',        // cream divider card
    text: '#232018',
    stamp: '#B33A27',
    icon: 'coins'
  },
  compete: {
    key: 'compete',
    name: 'COMPETE',
    tagline: 'Challenge accepted.',
    color: '#C25B33',        // rust divider card
    text: '#EFE9DA',
    stamp: '#B33A27',
    icon: 'dumbbell'
  },
  chaos: {
    key: 'chaos',
    name: 'CHAOS',
    tagline: 'Unplanned is\nsometimes the best\nplan.',
    color: '#191919',        // black divider card
    text: '#EFE9DA',
    stamp: '#232018',
    icon: 'bolt'
  },
  food: {
    key: 'food',
    name: 'FOOD',
    tagline: 'Good food.\nGood mood.',
    color: '#F2E092',        // pale yellow divider card
    text: '#232018',
    stamp: '#B33A27',
    icon: 'bowl'
  },
  newmissions: {
    key: 'newmissions',
    name: 'NEW MISSIONS',
    tagline: 'Capture it.\nRemember it.',
    color: '#EDE6D6',
    text: '#232018',
    stamp: '#232018',
    icon: 'lens'
  }
};

/* Every mission card. `steps` keep the original * bullet text.
   `reusable: true` = "This card can be used more than once". */
const BASE_DECK = [
  /* ------------------------- EXPLORE 01–16 ------------------------- */
  { id: 'm01', num: 1,  cat: 'explore', title: 'GO TO A FARM.',
    steps: ['Feed an animal', 'Take a ridiculous photo', 'Pick a favorite farm resident'] },
  { id: 'm02', num: 2,  cat: 'explore', title: 'PICK A RANDOM PIN AND GO. GET LOST.',
    steps: ['Drop a random pin', 'Follow the first thing that catches your attention', 'Find one weird thing'] },
  { id: 'm03', num: 3,  cat: 'explore', title: 'TOURIST/CULTURAL DAY.',
    steps: ['Visit a cultural or touristic place', 'Take one silly tourist photo', 'Buy a souvenir from this place'] },
  { id: 'm04', num: 4,  cat: 'explore', title: 'VISIT A PLACE BECAUSE THE NAME IS FUNNY.',
    steps: ['Visit the place', 'Order something', 'Rate it out of 10'] },
  { id: 'm05', num: 5,  cat: 'explore', title: 'VISIT A LOCAL MARKET OR DOWN TOWN.',
    steps: ['Visit the place', 'Order something', 'Buy a souvenir'] },
  { id: 'm06', num: 6,  cat: 'explore', title: 'RABBIT SCOOTER.',
    steps: ['Ride in Zamalek or somewhere new', 'Stop for a snack or drink', 'Race to a random landmark'] },
  { id: 'm07', num: 7,  cat: 'explore', title: 'COOKING CLASS.',
    steps: ['Follow instructions', 'Presentation', 'Judge each other [Goes without saying]', 'Take a messy picture [Flour]'] },
  { id: 'm08', num: 8,  cat: 'explore', title: 'ESCAPE ROOM.',
    steps: ['Follow instructions', 'No hints', 'Who gets the final clue is the winner'] },
  { id: 'm09', num: 9,  cat: 'explore', title: 'CINEMA.',
    steps: ['Pick a movie', 'Buy pop corn', 'Imitate movie poster'] },
  { id: 'm10', num: 10, cat: 'explore', title: 'PLANT POT PAINTING.',
    steps: ['Paint your pot', 'Name the plant', 'Keep it alive'] },
  { id: 'm11', num: 11, cat: 'explore', title: 'SALSA CLASS.',
    steps: ['Learn one move', 'Dance with a stranger', 'Ignore embarrassment'] },
  { id: 'm12', num: 12, cat: 'explore', title: 'MASSAGE DAY.',
    steps: ['Pick a place', 'Use all the facilities', 'Deep talk in Jacuzzi'] },
  { id: 'm13', num: 13, cat: 'explore', title: 'GO TO A CIRCUS.',
    steps: ['Watch every act until the finale', 'Recreate one act before leaving', 'Engage with the performers'] },
  { id: 'm14', num: 14, cat: 'explore', title: 'ASCEND/HIGH ROCKS.',
    steps: ['Reach the highest point we can', 'Take a victory photo at the top', 'Celebrate out loud'] },
  { id: 'm15', num: 15, cat: 'explore', title: 'TAKE NACHO FOR A WALK/A DOG CAFE.',
    steps: ['Let Nacho choose the pace', 'Buy him a treat or a new item', 'Make a new friend'] },
  { id: 'm16', num: 16, cat: 'explore', title: 'GO TO A ZOO.',
    steps: ['Find your spirit animal', 'Take a photo with it', 'Give it a ridiculous name'] },

  /* ------------------------- CONSUME 17–22 ------------------------- */
  { id: 'm17', num: 17, cat: 'consume', title: 'BUY EACH OTHER A DRINK.',
    steps: ['Pick a place', 'Surprise each other', 'Rate honestly'] },
  { id: 'm18', num: 18, cat: 'consume', title: 'BUY EACH OTHER A MYSTERY SNACK.',
    steps: ['Budget under 50 EG', 'Rate'] },
  { id: 'm19', num: 19, cat: 'consume', title: 'GROCERY ROULETTE.',
    steps: ['Pick mystery snacks', 'Taste everything', 'Take a picture of the best, by who'] },
  { id: 'm20', num: 20, cat: 'consume', title: 'WORST GIFT.',
    steps: ['Budget 200 EGP max', 'Make an awful wrapping', 'Keep it forever'] },
  { id: 'm21', num: 21, cat: 'consume', title: 'USELESS PURCHASE.',
    steps: ['Buy nonsense', 'Post about it', 'Go big'] },
  { id: 'm22', num: 22, cat: 'consume', title: 'LEGO.',
    steps: ['Buy a Lego', 'Build something together', 'Give it a name'] },

  /* ------------------------- COMPETE 23–36 ------------------------- */
  { id: 'm23', num: 23, cat: 'compete', title: 'ARCADE.',
    steps: ['Pick 5 games', 'Keep score', 'Winner gets the other a gift [Coupons]'] },
  { id: 'm24', num: 24, cat: 'compete', title: 'BOWLING.',
    steps: ['Play with a smaller choose', 'Play 1 round', 'Teach me a move'] },
  { id: 'm25', num: 25, cat: 'compete', title: 'GOLF.',
    steps: ['Understand the game', 'Play the full round', 'No phones'] },
  { id: 'm26', num: 26, cat: 'compete', title: 'PING PONG.',
    steps: ['Best of 3 rounds', '1 game with Chinese style', 'Drinks on loser'] },
  { id: 'm27', num: 27, cat: 'compete', title: 'DARTS.',
    steps: ['3 rounds each', 'Keep score', 'Celebrate dramatically'] },
  { id: 'm28', num: 28, cat: 'compete', title: 'BALANCE CHALLENGE.',
    steps: ['Best of 5 rounds', 'No second chances', 'Winner calls it'] },
  { id: 'm29', num: 29, cat: 'compete', title: 'WALL SIT.',
    steps: ['One attempt only', 'No complaints', 'Last standing wins'] },
  { id: 'm30', num: 30, cat: 'compete', title: 'PLANK.',
    steps: ['One round', 'No distractions', 'The winner to share his experience on tape'] },
  { id: 'm31', num: 31, cat: 'compete', title: 'ONE HAND CATCH.',
    steps: ['10 catches required', 'Same distance', 'Start over if dropped', 'Invent a celebration move'] },
  { id: 'm32', num: 32, cat: 'compete', title: 'PICKLEBALL. NOW.',
    steps: ['Play one full game doubles', 'Play one full game singles', 'Winner keeps the card'] },
  { id: 'm33', num: 33, cat: 'compete', title: 'BUMPER CARS.',
    steps: ['Pick rival', 'Every hit is a point', 'No mercy'] },
  { id: 'm34', num: 34, cat: 'compete', title: 'BUMPER CARS/MALAHY.',
    steps: ['Pick rival', 'Every hit is a point', 'No mercy'] },
  { id: 'm35', num: 35, cat: 'compete', title: 'YOGA CLASS.',
    steps: ['Try one pose we’ve never done', 'Leave feeling stretched', 'Hold a balance pose the longest'] },
  { id: 'm36', num: 36, cat: 'compete', title: 'AQUAFIT.',
    steps: ['Commit to every exercise', 'Don’t complain about looking silly', 'Survivor [less falls], name it'] },

  /* ------------------------- CHAOS 37–49 ------------------------- */
  { id: 'm37', num: 37, cat: 'chaos', title: 'ATTEND A STRANGER’S WEDDING.',
    steps: ['Dress appropriately', 'Stay 1 hour min', 'Dance with them, enjoy the cake'] },
  { id: 'm38', num: 38, cat: 'chaos', title: 'ROAD TRIP UNDER 2 HOURS.',
    steps: ['Choose a destination within 2 hours', 'No rushing allowed', 'Collect one memory, one story'] },
  { id: 'm39', num: 39, cat: 'chaos', title: 'WATCH SUNRISE/SUNSET.',
    steps: ['Find a spot with a view', 'Arrive before the show starts', 'Capture one photo worth keeping'] },
  { id: 'm40', num: 40, cat: 'chaos', title: 'GO TO DAHAB.',
    steps: ['Plan it', 'Ride bikes', 'Explore a new spot to be ours'] },
  { id: 'm41', num: 41, cat: 'chaos', title: 'POOL.',
    steps: ['Plan it', 'Breath challenge', 'Eat like kids [Pizza elnady, Panne]'] },
  { id: 'm42', num: 42, cat: 'chaos', title: 'SILLY OUTFITS.',
    steps: ['Decide a theme [chat GPT decides]', 'Wear it publicly', 'Photo evidence required'] },
  { id: 'm43', num: 43, cat: 'chaos', title: 'TALK TO A STRANGER.',
    steps: ['Learn their name', 'Learn one story, ask for advice', 'Take a photo with them'] },
  { id: 'm44', num: 44, cat: 'chaos', title: 'CUT YOUR HAIR. NOW.',
    steps: ['Decide the change', 'No backing out', 'Take before and after photos'] },
  { id: 'm45', num: 45, cat: 'chaos', title: 'RECREATE AN OLD PHOTO.',
    steps: ['Find the original', 'Match the pose', 'Compare results'] },
  { id: 'm46', num: 46, cat: 'chaos', title: 'KODAK.',
    steps: ['Use props', 'Be serious', 'Print pictures, hang it in the room'] },
  { id: 'm47', num: 47, cat: 'chaos', title: 'KARAOKE NIGHT.',
    steps: ['Pick risky song', 'Sing the whole song', 'Document in a video'] },
  { id: 'm48', num: 48, cat: 'chaos', title: 'GAME NIGHT.',
    steps: ['We go to Zamalek store [buy 2 games]', 'Winner picks dessert', 'Snacks is a must'] },
  { id: 'm49', num: 49, cat: 'chaos', title: 'CONCERT OR STAND UP COMEDY SHOW.',
    steps: ['Book the event', 'Wear same outfits', 'Scream in the middle of the crowd'] },

  /* ------------------------- FOOD 50–56 ------------------------- */
  { id: 'm50', num: 50, cat: 'food', title: 'TRY A NEW CUISINE.',
    steps: ['Order something we can’t pronounce', 'Let the waiter/Chef choose', 'Share everything', 'Pick a favorite'] },
  { id: 'm51', num: 51, cat: 'food', title: 'STREET FOOD.',
    steps: ['Visit 3 vendors', 'Try something new', 'Rank them'] },
  { id: 'm52', num: 52, cat: 'food', title: 'BREAKFAST DATE.',
    steps: ['Pick a nice place', 'Dress like a morning date', 'Meet before noon [Challenge I know]'] },
  { id: 'm53', num: 53, cat: 'food', title: 'ITEM HUNTING.', reusable: true,
    steps: ['Pick an item', 'Decide the best 5 places to make it', 'Take notes and rate'] },
  { id: 'm54', num: 54, cat: 'food', title: 'SPICY CHALLENGE.', reusable: true,
    steps: ['Pick a restaurant [Indian maybe]', 'Order spicy items', 'Last survivor wins'] },
  { id: 'm55', num: 55, cat: 'food', title: 'WINGS.', reusable: true,
    steps: ['New flavor challenge', 'Finish your portion', 'Next time we make it'] },
  { id: 'm56', num: 56, cat: 'food', title: 'BLIND FOLD EATING.', reusable: true,
    steps: ['One round each', 'No complaints', 'Dessert on the loser'] }
];

/* Blank "New Mission" slots from the printed deck (57–60).
   They become real cards once the player writes them. */
const NEW_MISSION_SLOTS = [57, 58, 59, 60];

/* "Before we start" rules card */
const RULES = [
  'If a card is drawn, we do it',
  'Every mission requires evidence',
  'If the mission goes wrong, it becomes a better story',
  'New missions may be added at any time',
  'Poor decisions are encouraged'
];

/* "Random dares" card */
const DARES = [
  'Judge people around us',
  'Tell the story of how did we meet',
  'Learn one sentence with a new language',
  'Talk as a professional athlete'
];

const DECK_OWNERS = 'Farida & Noha';
const DECK_DATE = 'July, 2026';
