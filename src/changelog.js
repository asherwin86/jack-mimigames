/** A short, hand-maintained "What's New" list — newest first. Shown on the
 *  menu, under the trailer. Keep entries brief; this isn't a commit log. */
export const CHANGELOG = [
  {
    title: 'Switch to 200 and 1000 Mimi Games',
    detail: 'The Switch button now shows all the arcades: 51, 200 and 1000 Mimi Games. In the Windows app, pick one and it opens while this one closes. It finds the ones on your computer by itself, and Get it downloads one you do not have yet. In a browser you can go to 51; 200 and 1000 are only Windows apps for now.',
  },
  {
    title: 'The Christmas trees can be moved',
    detail: 'Pick up a tree in the corner of the menu and put it somewhere else: drag it with the mouse or a finger, or on a controller put the cursor on it and hold A. Did somebody hide something? Only until 6 January, so be quick.',
  },
  {
    title: 'Tidier Settings',
    detail: 'At Christmas the Holiday colours button was too long and ran into the one next to it. That is fixed, and Host and Admin now look like the other buttons.',
  },
  {
    title: 'Corruption works in Firefox, and its logo behaves',
    detail: 'In Firefox the copy of the arcade next to the Corruption panel stayed black, because the browser would not let it look for a controller. It shows up now. The panel also tells you while the copy is starting, and Crash it says so if there is nothing to crash yet. The logo keeps its length while Scramble names is on, and switching that off really puts the names back.',
  },
  {
    title: 'Christmas cannot be turned off',
    detail: 'It is Christmas! The trees, the snow, the fairy lights and the bells now stay on until 6 January, whatever the Holiday colours switch says. After that the switch works like before.',
  },
  {
    title: 'Buy powers from the menu',
    detail: 'The powers shop now works on the menu too. Before, every power there was greyed out until you were in a game, even with infinite Rocoins. Buy one on the menu and it switches itself on when you play your next game. If that game cannot use it, it stays saved for another one. Press Cancel to get your Rocoins back.',
  },
  {
    title: 'Nyan Cat plays Christmas bells',
    detail: 'While the Christmas theme is showing, Nyan Cat\'s tune rings out on bells, ding ding ding, and runs into Jingle Bells with sleigh bells shaking along. Press and hold the cat to hear it louder. The everyday tune comes back after 6 January.',
  },
  {
    title: 'Only one arcade open at a time',
    detail: 'In the Windows app, if you open this while 200 or 1000 Mimi Games is open, the open one comes to the front instead. It now does that without leaving a hidden helper program running in the background.',
  },
  {
    title: 'Merry Christmas! Trees, snow and fairy lights',
    detail: 'The menu is dressed for Christmas: a decorated tree with twinkling lights and presents in each bottom corner, falling snow and a string of fairy lights along the top. The sky drifts slowly through red, green and gold. It stays until 6 January.',
  },
  {
    title: 'Corruption: a real copy of the arcade, live code and a remote control',
    detail: 'The bonus game Corruption now runs an actual second copy of the whole arcade inside itself, sealed off so it can never touch your real saves, scores, account or Rocoins. You can play it, corrupt it with the panel (tiles melt, flip, scramble, go black and spread), or type real code that runs inside the copy while it is running, even rewriting the menu own code. Reboot the copy and it comes back clean. Press Control from another device to get a code and a web address: open it on a phone or laptop on the same Wi-Fi and you get the same buttons and a code box that drive the copy from there.',
  },
  {
    title: 'Corruption now looks exactly like the real menu',
    detail: 'The bonus game Corruption now shows a copy of this whole menu built from the real one: the rainbow sky and floating props, the turning title, the trailer and the What is new box, the search box and buttons, the chips and all the game tiles, with a Corruption Panel to wreck it with: a corruption slider, glitch colours, scrambled names, wobble, melt, TV static, flip, blackout, tearing bars, spreading corruption, a burst, corrupt or repair everything, and a fake crash screen. Click a tile to corrupt it and Shift-click to repair it. It is only a copy: nothing it does reaches the real arcade, your scores, your settings or your Rocoins, and nothing is saved when you leave.',
  },
  {
    title: 'Blockcraft: new world screen, modes, world types and an inventory',
    detail: 'New World now opens a Create New World screen. Choose Survival, Creative or Hardcore, a difficulty (Peaceful, Easy, Normal, Hard) and a world type: Normal, Amplified (tall steep mountains), Superflat or Debug (every block in a grid). In survival you have hearts, dig blocks into your inventory, use them up when you build, and can be hurt by falls, drowning and fighters. Hardcore is one life: when you die the world is over. Press E for the inventory: a free-block palette in creative, a 36-slot backpack in survival. Bedrock is a new block. The Nether, the End and new textures are coming next.',
  },
  {
    title: 'The finder opens the game for you',
    detail: 'When your search leaves exactly one game, or you type a game\'s whole name, the menu now says Opening it and goes into the game after a moment. Keep typing or press Escape to stay on the menu, and press Enter to go in straight away. When several games match, nothing opens by itself: type more of the name, or press the one you want.',
  },
  {
    title: 'Find a game by saying what you want',
    detail: 'The search box now understands what you feel like playing. Type relaxing, racing, with friends, a quick game, something I can think about, or like Tetra Drop, and the games come back best match first, each with the reason it matched. It copes with typos, and suggests things to try when nothing matches. There is also a Surprise me button that opens a game, favouring ones you have not played. It is free, works offline, and respects parental controls (blocked games are never found).',
  },
  {
    title: 'Reach this computer from anywhere',
    detail: 'The Windows app\'s Host window has a new Outside your Wi-Fi section. With the free Tailscale installed and signed in, one button gives this computer a stable web address that works from anywhere: the game, the account server and the PvP arena all go out through it. The controls that start and stop hosting are now protected by a secret only the app knows, so nobody can reach them through the tunnel.',
  },
  {
    title: 'Host the arena and keep your accounts',
    detail: 'The Windows app now also runs the Blockcraft PvP arena on this computer (Host window > Blockcraft PvP arena), and its account server can use the same account storage as the website, so every account, Rocoin and parental rule stays. Give it the three storage values once (Host window > Account storage) and this computer becomes the default address for accounts and for Blockcraft Join PvP Arena in the app. Phones on your Wi-Fi that open this computer get the arena too. Handy while the website servers are down.',
  },
  {
    title: 'Admin button on the pause screen',
    detail: 'The pause screen now has an Admin button, so you can open the admin console in the middle of a game with a tap or a controller instead of a keyboard shortcut. From there you can run powers for free, press Go crazy and more. It asks for the admin password the first time and remembers it, and it is hidden while parental controls are on.',
  },
  {
    title: 'Go crazy button',
    detail: 'The admin console has a Go crazy button (or type crazy). The colours cycle and every couple of seconds something wild happens: the screen spins, wobbles, zooms, flips, shakes or blurs, the game speeds up or slows down, confetti falls and the camera swings in and out. Press it again, or type crazy, to stop; it also stops when the game ends. It never strobes, and it stays off on devices set to reduced motion.',
  },
  {
    title: 'More admin commands',
    detail: 'The admin console has many new commands: power runs any power for free during a game, random opens a random game, setting changes the display toggles, scores shows or clears best scores, backup and restore save your Rocoins, scores and settings to a file, reports opens the bug inbox, account shows or signs out, plus fullscreen, reload and reset settings. Type help to see them all. Also, pressing Shift on its own flips the sky as before, but Shift with another key no longer does.',
  },
  {
    title: 'Bug report notifications',
    detail: 'When someone sends a bug report, the arcade owner now gets a pop-up on the computer (a Windows notification in the desktop app) showing who sent it, which game and what they wrote. Clicking it opens the inbox. It works while the app is open, even minimised, and when you are signed in as the owner. On the website, the Inbox has a Turn on notifications button.',
  },
  {
    title: 'Admin console',
    detail: 'Settings now has an Admin button (or press Shift and the backtick key). Enter the admin password and you get a console with commands: give or take Rocoins, set an exact amount, infinite Rocoins on or off, open any game by name, force or switch off the holiday colours, show the build and device info, test or change the account server address, clear the saved app and reload, and reset the wallet. Type help to see them all. It stays shut while parental controls are on for that device.',
  },
  {
    title: 'Tag Game updated',
    detail: 'Tag Game has a new build: you can now watch other games live with the Spectate button (follow a player or fly around), there is a new School map, and online play is back because the game now uses the new Tag Game server. It is on the website, in the Tag Game tile after the 100 games.',
  },
  {
    title: 'The Android app tells you when there is a new version',
    detail: 'When a newer version of 100 Mimi Games is out, the Android app now shows a banner with an Update button. Tap it, open the file that downloads, and tap Install; your progress is kept. Android does not let an app installed this way replace itself without that last tap, so this is as automatic as it can be. You need to install this version once by hand; after that the banner finds every new one.',
  },
  {
    title: 'Host for other devices (Windows app)',
    detail: 'The Windows app can now be the server. Open Host in the menu to see this computer\'s address and a QR code: phones, tablets and other computers on the same Wi-Fi can open it and play from your computer, with accounts that live on your computer. The app also announces itself to the website, so a phone that opens the site on the same network is offered a Join button. It is a jump, not a silent switch, because browsers do not let an https website talk to a plain-http address on your network. In the app itself, if the website\'s account server is down it now uses the one running inside the app instead (tick Always use this computer\'s server in the Host window to skip the check). Accounts are separate on each server. Stop hosting and Start hosting buttons turn it off and on without closing the app. The first time, Windows may ask to allow network access: choose Private networks.',
  },
  {
    title: 'Parental controls follow your child',
    detail: 'A parent can now put the rules on their childs account, so they apply on every phone, tablet, TV or computer the child signs in on. In Parental controls, sign in to your own account, type your childs account name and send the request. The child signs in on any device and accepts, and from then on you manage the rules from your own account. Play time adds up across devices, and only the parent can change or remove the rules.',
  },
  {
    title: 'Parental controls',
    detail: 'Settings now has Parental controls, protected by a parent PIN. A parent can set a daily play-time limit (one for school days, one for weekends), allowed play hours, a break reminder, and block individual games or whole categories. When the time is up the arcade locks until a parent adds time with the PIN. The Unity games count too, and there is a Keep inside the arcade switch that hides the 51 Mimi Games link, sign-in and bug reports. It is kept on this device, so it works as a house rule rather than a security system.',
  },
  {
    title: 'Sky Hop Party and Tag Game join the hub',
    detail: 'Two more Unity games now have tiles after the 100 games: Sky Hop Party (race over floating islands, solo or online) and Tag Game (dodge the taggers in practice mode, or play online). Like Island Kart Rush they run on their own page and are big downloads, so the Windows and Android apps open the website for them. Their online modes use their own servers, which can take up to about a minute to wake after a quiet spell.',
  },
  {
    title: 'One hub: Island Kart Rush (Unity) and 51 Mimi Games',
    detail: 'The menu now has two extra tiles after the 100 games. Island Kart Rush is a kart racer made in Unity that runs in your browser on its own page (a big download the first time). The 51 Mimi Games tile opens the sister arcade. In the Windows and Android apps the Kart Rush tile opens the website, because the game is too big to carry inside the apps.',
  },
  {
    title: 'Switching goes fullscreen',
    detail: 'When you switch between 100 Mimi Games and 51 Mimi Games in a browser, the page you arrive at asks to go fullscreen so there is no address bar. Browsers only allow that after a tap, so if it is refused a small hint says Tap anywhere for fullscreen and your first tap does it. iPhone Safari has no fullscreen for web pages at all: add the site to your Home Screen (now set up to open with no bars) and it fills the screen.',
  },
  {
    title: 'Switch button opens your 51 app (Windows)',
    detail: 'In the Windows app, Switch to 51 Mimi Games now starts your 51 Mimi Games app and closes this one. The first time it asks where that app is (a normal file picker) and remembers; right-click the button to choose a different one. The website and the other apps still open the 51 website.',
  },
  {
    title: 'Switch to 51 Mimi Games',
    detail: 'A new Switch to 51 Mimi Games button on the menu takes you to the sister arcade. On the website it opens in the same tab (Back returns here); in the desktop and Android apps it opens your browser.',
  },
  {
    title: 'Account tools for the arcade owner',
    detail: 'The account server has a new operator command, scripts/hub-admin.mjs, to rename an account, set its password and choose who can read the bug report inbox. It only works when the server owner sets a secret admin token.',
  },
  {
    title: 'Bug reports from players',
    detail: 'There is a new Report a bug button on the menu and on the pause screen. Anyone can use it, signed in or not: pick bug, idea or other, describe what happened, and it goes to the arcade owner along with the game and device. Signed in as owen, the same window has an Inbox tab to read and tick off reports.',
  },
  {
    title: 'Holidays days-left counter',
    detail: 'During the school holidays a small "Holidays: 9 days left" tag sits next to the FPS counter, on the menu and inside every game. It counts down each day, says "last day!" on the final day, and disappears when the holidays end. The Holiday colours switch in Settings hides it.',
  },
  {
    title: 'School holiday colours',
    detail: 'During the school holidays the menu background flashes through every colour in the arcade palette, one flat colour at a time, in a new random order each time you open it, with a small greeting under the title. It changes twice a second with a quick fade, so it is fast and lively but stays under the safe flashing limit. Turn it off any time with the Holiday colours switch in Settings. (Victorian school holiday dates.)',
  },
  {
    title: 'Easier to find on Google and other search engines',
    detail: 'The website now has a proper page title and description, share previews (the picture and text you see when the link is posted in chats), a sitemap, a robots file and structured data listing all 100 games, so search engines can understand and list it.',
  },
  {
    title: 'Rocoin tools in your profile',
    detail: 'The account window has a new "Rocoin tools" tick-box. Ticking it asks for a password; with the right one you can give yourself Rocoins or switch on infinite Rocoins (powers cost nothing). The menu and admin panel show an infinity sign while it is on.',
  },
  {
    title: '40 new games (61-100) — now 100 games',
    detail: 'Puzzles: Minesweeper, Crate Push, Tower of Hanoi, Peg Solitaire, Knight\'s Tour, Eight Queens, Water Sort, Pipe Turn, Gem Swap, Odd Cube, Math Dash and Colour Clash. Vs the bot or the house: Tic-Tac-Toe, Reversi, Five in a Row, Mancala, Dots and Boxes, Blackjack, Pig Dice and Slot Machine. Action: Star Fighter, Missile Defence, Turret Defence, Light Cycles, Ghost Hunt, Jetpack Run, Sky Climb, Tightrope, Highway Rush and Numbers Blast. Sport: Penalty Kicks, Goalkeeper, Home Run Derby, Curling, Plinko, Track Sprint, Keepie Uppie, Ski Jump, Pool Break and Slingshot Smash. Every one has its own Rocoin challenges.',
  },
  {
    title: '10 more new games (51-60) — now 60 games',
    detail: 'Aim and timing: Bubble Pop, Dart Board, Reaction Test, Fishing Pond, Crane Claw, Bowling Lane, Mini Golf, Archery Range and Skee-Ball. Puzzle: Bubble Shooter. Every one has its own Rocoin challenges.',
  },
  {
    title: '9 more new games (42-50)',
    detail: 'Action: Tank Battle, Horde Survivor, Rocket Lander, Slalom Ski and Air Hockey. Puzzle and strategy: Tetra Drop, 2048 Merge, Parking Panic and Battleship. That makes 50 games.',
  },
  {
    title: '10 new games (32-41)',
    detail: 'Puzzles: Memory Match, Sliding Puzzle, Lights Out, Colour Flood and Connect Four (vs a bot that gets sharper). Arcade: Invader Grid, Pac-Cube, Flappy Cube, Gravity Flip and Catch the Stars. Each one has its own Rocoin challenges.',
  },
  {
    title: 'New in Orbit Dodge and Blockcraft',
    detail: 'Orbit Dodge: gold stars count 3, white chrono stars slow the debris rings for 5 seconds. Blockcraft: seven new blocks — Glowstone (always bright, found in small pockets deep underground), Ice, red / blue / yellow / green Wool and Bookshelf. The hotbar grows to 18 slots: click or scroll to reach the new ones.',
  },
  {
    title: 'New in Hurdle Runner, Free Throw, Plate Spinner, Grapple Gap, Skeet Range and Arena Fighter',
    detail: 'Hurdle Runner: coins on the track (+10 m) — the high ones need a jump. Free Throw: two makes in a row and the next ball is a gold money ball (double points, +5 s). Plate Spinner: six saves in a row calm every plate. Grapple Gap: white slingshot anchors and a safety net that catches one fall. Skeet Range: gold clays (count 3, forgive 2 misses) and red decoys you must not shoot. Arena Fighter: land hits to fill a super meter, then press L.',
  },
  {
    title: 'New in Whack-a-Cube, Fruit Slice, Wrecking Ball, Frog Hopper and Artillery Duel',
    detail: 'Whack-a-Cube: white clock cubes add 4 seconds. Fruit Slice: golden fruit starts a frenzy (double fruit, double points) and pink hearts give a life back. Wrecking Ball: red TNT blocks blow up their neighbours. Frog Hopper: catch the golden fly to win a life back. Artillery Duel: some targets slide side to side (worth 50% more) and a bullseye earns a spare shell.',
  },
  {
    title: 'New in Beat Lanes, Colour Rush, Lava Floor, Maze Escape and Brick Wall',
    detail: 'Beat Lanes: white star notes give a life and 5 seconds of double points. Colour Rush: big gold rounds pay triple, and every 15 streak wins a life back. Lava Floor: blue coolant orbs push the lava down. Maze Escape: cyan shards take 4 seconds off. Brick Wall: bricks drop capsules — wide paddle, slow ball or an extra life.',
  },
  {
    title: 'New in Paddle Rally, Platform Hop, Sumo Arena and Tunnel Run',
    detail: 'Paddle Rally: a glowing target on the far wall — bounce the ball off it for bonus points, and every third buys back a life. Platform Hop: cyan springs that fire you two floors up. Sumo Arena: a huge boss rolls in every fifth wave (worth 3 shoves). Tunnel Run: fly through the blue orbs to slow the tunnel down.',
  },
  {
    title: 'New in Block Stacker, Asteroid Blaster, Marble Maze and Simon Cubes',
    detail: 'Block Stacker: three perfect drops in a row win some width back. Asteroid Blaster: glowing rocks that mend your hull or give 7 seconds of rapid fire. Marble Maze: cyan time crystals take 2 seconds off. Simon Cubes: every fifth round you play the sequence backwards.',
  },
  {
    title: 'New in Cube Dodger, Sky Hoops, Snake Cube and Gem Grab',
    detail: 'Cube Dodger: shield pickups soak up a crash, stars add 40 m. Sky Hoops: a small golden ring every seventh — worth 3 rings and 5 seconds. Snake Cube: golden apples (+3 length, vanish fast) and rocks that appear as you grow. Gem Grab: magnet and ice-crystal power-ups — reel in gems, or freeze the drones.',
  },
  {
    title: 'Kart Circuit: laps count up, and no more sudden last place',
    detail: 'Every lap you finish adds to a running Laps total (top bar) that is the game\'s score. Fixed the position readout dropping you from 1st to last for a few seconds after each lap (it also confused the bots\' speed), and the same jump at the start.',
  },
  {
    title: 'Rocoins and powers',
    detail: 'Beat challenges — three targets in every game, three new daily ones, and one-off badges — to earn Rocoins, then spend them on powers in any game: slow-mo, wide view, wireframe, disco, confetti, plus Blockcraft and Kart Circuit specials. Press ` (or the coin button) to open the panel; type commands if you like. Signed in, your Rocoins are backed up to your account and follow you to other devices.',
  },
  {
    title: 'See where you\'re signed in',
    detail: 'Open your account (top of the menu) to see every device signed in — "Chrome on Windows", "Desktop app" and so on, with when each was last active — and sign any of them out, or all the others at once.',
  },
  {
    title: 'Accounts, cloud worlds and Kart online',
    detail: 'Sign in (top of the menu) and your Blockcraft worlds are kept on your account — open them on any device. Kart Circuit\'s Play with Friends and Play Online modes are back, running through the new account server.',
  },
  {
    title: 'New game: Kart Circuit',
    detail: 'A 3D arcade kart racer — drift for mini-turbos, grab items and coins, race rivals across 14 tracks and cups, solo or split-screen with up to 4 on one keyboard. Game #31; every lap you finish counts toward its score, which only ever goes up.',
  },
  {
    title: 'PvP worlds with bots',
    detail: 'Tick "PvP mode" when you make a New World and it gets hearts, fighting, loot and AI bots — solo or hosted for friends — with the Bots slider and AI level in the Multiplayer panel. The public PvP arena is now people-only (no bots).',
  },
  {
    title: 'Blockcraft: a bow',
    detail: 'Slot 2 is a bow — hold to draw, release to shoot. Arrows arc and stick in blocks, other players see them fly, and in PvP a longer draw hits harder (up to a sword hit) from up to 70 blocks away.',
  },
  {
    title: 'PvP: AI opponents',
    detail: 'The PvP arena has AI bots so there is always someone to fight. Choose how many (0 to 50) with the Bots slider and how tough — Super easy, Easy, Medium, Hard or Extreme. Bots start a fair walk away and only charge once you find them, and they shoot bows from range — better aim on harder levels. Kill one and it may drop loot: armour (each piece takes 10% off hits), golden apples (heal + 2 extra hearts) or, rarely, an enchanted golden apple (+8 extra hearts). Your bots chase only you, so AI or real people, your call.',
  },
  {
    title: 'Tidier menu',
    detail: 'Background props, Music, Black sky, Stop spinning, High contrast and Compact now live in one Settings box (the ⚙ button by the search bar) instead of a row across the screen.',
  },
  {
    title: 'Public server list',
    detail: 'Host a Blockcraft game from the desktop app (or a browser tab), tick "List my hosted game publicly", and it appears in everyone\'s Public servers list on the website. The desktop app keeps serving even when minimised.',
  },
  {
    title: 'Shooting stars',
    detail: 'The menu sky now has shooting stars streaking across it (they go away with the "Background props" toggle).',
  },
  {
    title: 'Blockcraft: PvP arena',
    detail: 'A PvP server adds hearts, knockback, respawns and a kill scoreboard. Grab the sword from your hotbar (key 1) and hit the player under your crosshair. Flying is off in the arena. Always-on servers can be joined in one click.',
  },
  {
    title: 'Blockcraft: custom skins',
    detail: 'Import any Minecraft skin PNG (64×64 or the older 64×32) in the Multiplayer panel — other players see you wearing it, arms and legs swinging as you walk.',
  },
  {
    title: 'Gamepad support everywhere',
    detail: 'The menu and nearly every game now play with a controller — D-pad/stick navigation, and buttons mapped to fit each game.',
  },
  {
    title: 'Start and Pause screens',
    detail: "Every game shows a title card before it begins, and Escape mid-run pauses instead of dropping you straight back to the menu.",
  },
  {
    title: 'Blockcraft: multiplayer',
    detail: 'Host a world straight from your browser, or connect to a self-hosted server — play together and chat.',
  },
  {
    title: 'Blockcraft: infinite worlds',
    detail: 'Chunk-streamed worlds with no edge, typed seeds, multiple saved worlds, and export/import backups.',
  },
  {
    title: 'Display options',
    detail: 'Black sky, stop spinning, high contrast, and a compact layout — next to Background props, below.',
  },
  {
    title: '9 new games',
    detail: 'Including a 3D arena fighter, free throw, a grapple-swing platformer, and more.',
  },
];
