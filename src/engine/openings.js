import { WHITE } from './constants.js';
import { ChessBoard } from './board.js';

// Comprehensive ECO Opening Book compiled at startup via real legal move verification
const OPENING_ENTRIES = [
  // A00-A09 Flank Openings
  { eco: 'A00', name: 'Polish (Orangutan) Opening', moves: 'b4', theme: 'Flank queenside pawn thrust targeting b5 and fianchetto' },
  { eco: 'A00', name: 'Grob Attack', moves: 'g4', theme: 'Ultra-aggressive kingside flank push' },
  { eco: 'A01', name: 'Nimzowitsch-Larsen Attack', moves: 'b3', theme: 'Hypermodern control of the e5/d4 central squares via b2' },
  { eco: 'A02', name: "Bird's Opening", moves: 'f4', theme: 'Controls e5 from the flank, aiming for kingside attack' },
  { eco: 'A03', name: "Bird's Opening: Dutch Variation", moves: 'f4 d5', theme: 'Reversed Dutch setup contesting central space' },
  { eco: 'A04', name: 'Réti Opening', moves: 'Nf3', theme: 'Flexible hypermodern development restraining e5' },
  { eco: 'A06', name: 'Réti Opening: Main Line', moves: 'Nf3 d5', theme: 'Black claims central d5 while White keeps pawn tension fluid' },
  { eco: 'A09', name: 'Réti Opening: Advance Variation', moves: 'Nf3 d5 c4', theme: 'Undermining Black’s d5 center immediately with c4' },
  { eco: 'A07', name: "King's Indian Attack", moves: 'Nf3 d5 g3', theme: 'Fianchetto setup aiming for e4 break and kingside play' },

  // A10-A39 English Opening
  { eco: 'A10', name: 'English Opening', moves: 'c4', theme: 'Asymmetric control of d5; avoids early center commitment' },
  { eco: 'A13', name: 'English Opening: Agincourt Defense', moves: 'c4 e6', theme: 'Solid setup ready to transpose to QGD or Catalan' },
  { eco: 'A15', name: 'English Opening: Anglo-Indian', moves: 'c4 Nf6', theme: 'Flexible knight development keeping Black options open' },
  { eco: 'A20', name: 'English Opening: Reversed Sicilian', moves: 'c4 e5', theme: 'Black seizes e5; White plays a Sicilian up a tempo' },
  { eco: 'A22', name: 'English Opening: Two Knights', moves: 'c4 e5 Nc3 Nf6', theme: 'Balanced development fighting over d4 and e4' },
  { eco: 'A25', name: 'English Opening: Closed System', moves: 'c4 e5 Nc3 Nc6 g3', theme: 'Botvinnik/fianchetto pressure down the h1-a8 diagonal' },
  { eco: 'A30', name: 'English Opening: Symmetrical Variation', moves: 'c4 c5', theme: 'Mirror control of d4 and d5 leads to positional maneuvering' },

  // A40-A99 d4 Sidelines, Benoni, Dutch
  { eco: 'A40', name: "Queen's Pawn Game", moves: 'd4', theme: 'Direct central space claim with protected queen support' },
  { eco: 'A41', name: "Queen's Pawn: Modern / Wade Defense", moves: 'd4 d6', theme: 'Flexible dark-square structure preparing e5 or Bg4' },
  { eco: 'A43', name: 'Old Benoni Defense', moves: 'd4 c5', theme: 'Immediate flank strike against d4 inviting d5' },
  { eco: 'A45', name: 'Trompowsky Attack', moves: 'd4 Nf6 Bg5', theme: 'Early bishop pin questioning Black’s knight before c4' },
  { eco: 'A46', name: 'Torre Attack', moves: 'd4 Nf6 Nf3 e6 Bg5', theme: 'Classical solid piece play pinning the f6 knight' },
  { eco: 'A48', name: 'London System (vs KID)', moves: 'd4 Nf6 Nf3 g6 Bf4', theme: 'Harmonious pyramid structure with early Bf4' },
  { eco: 'A50', name: 'Indian Defense', moves: 'd4 Nf6 c4', theme: 'White expands queenside space before committing knights' },
  { eco: 'A52', name: 'Budapest Gambit', moves: 'd4 Nf6 c4 e5', theme: 'Tactical gambit seeking fast piece activity against e4/c4' },
  { eco: 'A53', name: 'Old Indian Defense', moves: 'd4 Nf6 c4 d6', theme: 'Solid dark-square formation aiming for e5' },
  { eco: 'A56', name: 'Benoni Defense', moves: 'd4 Nf6 c4 c5 d5', theme: 'Asymmetric pawn wedge: White queenside vs Black kingside' },
  { eco: 'A57', name: 'Benko Gambit', moves: 'd4 Nf6 c4 c5 d5 b5', theme: 'Positional pawn sacrifice for long-term a/b-file pressure' },
  { eco: 'A60', name: 'Modern Benoni', moves: 'd4 Nf6 c4 c5 d5 e6 Nc3 exd5 cxd5 d6', theme: 'Sharp dynamic imbalance with queenside majority for Black' },
  { eco: 'A80', name: 'Dutch Defense', moves: 'd4 f5', theme: 'Combative flank control of e4 seeking kingside attack' },
  { eco: 'A85', name: 'Dutch Defense: Classical', moves: 'd4 f5 c4 Nf6 Nc3 e6', theme: 'Balanced control of e4 before deciding d6 or d5' },
  { eco: 'A87', name: 'Dutch Defense: Leningrad Variation', moves: 'd4 f5 c4 Nf6 g3 g6 Bg2 Bg7', theme: 'Double fianchetto struggle for central dark squares' },
  { eco: 'A90', name: 'Dutch Defense: Stonewall', moves: 'd4 f5 c4 Nf6 g3 e6 Bg2 d5', theme: 'Concrete pawn clamp on e4 with kingside attacking plans' },

  // B00-B19 Unorthodox e4, Scandinavian, Alekhine, Pirc, Caro-Kann
  { eco: 'B00', name: "King's Pawn Opening", moves: 'e4', theme: 'Immediate central stake opening diagonals for queen and bishop' },
  { eco: 'B01', name: 'Scandinavian Defense', moves: 'e4 d5', theme: 'Direct central challenge forcing early clarification' },
  { eco: 'B01', name: 'Scandinavian: Modern Variation', moves: 'e4 d5 exd5 Nf6', theme: 'Black recaptures with piece activity instead of early Qa5' },
  { eco: 'B01', name: 'Scandinavian: Main Line Qa5', moves: 'e4 d5 exd5 Qxd5 Nc3 Qa5', theme: 'Solid Caro-style pawn structure with active queen' },
  { eco: 'B02', name: "Alekhine's Defense", moves: 'e4 Nf6', theme: 'Hypermodern provocation inviting White pawns to overextend' },
  { eco: 'B03', name: "Alekhine's Defense: Four Pawns Attack", moves: 'e4 Nf6 e5 Nd5 d4 d6 c4 Nb6 f4', theme: 'Maximum central expansion vs Black’s counter-attack' },
  { eco: 'B06', name: 'Modern Defense', moves: 'e4 g6', theme: 'Hypermodern fianchetto attacking White’s center from afar' },
  { eco: 'B07', name: 'Pirc Defense', moves: 'e4 d6 d4 Nf6 Nc3', theme: 'Flexible kingside fianchetto counterpunching the e4-d4 duo' },
  { eco: 'B09', name: 'Pirc Defense: Austrian Attack', moves: 'e4 d6 d4 Nf6 Nc3 g6 f4', theme: 'White launches an aggressive three-pawn central storm' },
  { eco: 'B10', name: 'Caro-Kann Defense', moves: 'e4 c6', theme: 'Solid preparation for d5 keeping the light-squared bishop free' },
  { eco: 'B12', name: 'Caro-Kann: Advance Variation', moves: 'e4 c6 d4 d5 e5', theme: 'Space vs Black’s healthy pawn chain and Bf5 development' },
  { eco: 'B12', name: 'Caro-Kann: Tal Variation', moves: 'e4 c6 d4 d5 e5 Bf5 h4', theme: 'Sharp kingside space grab threatening the f5 bishop' },
  { eco: 'B13', name: 'Caro-Kann: Exchange Variation', moves: 'e4 c6 d4 d5 exd5 cxd5', theme: 'Symmetrical structure with Carlsbad minority-attack themes' },
  { eco: 'B14', name: 'Caro-Kann: Panov-Botvinnik Attack', moves: 'e4 c6 d4 d5 exd5 cxd5 c4', theme: 'Active piece play at the cost of an isolated queen pawn' },
  { eco: 'B18', name: 'Caro-Kann: Classical Variation', moves: 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5', theme: 'Rock-solid classical endgame structure for Black' },

  // B20-B99 Sicilian Defense
  { eco: 'B20', name: 'Sicilian Defense', moves: 'e4 c5', theme: 'Fighting asymmetrical imbalance: Black contests d4 from the flank' },
  { eco: 'B21', name: 'Sicilian: Smith-Morra Gambit', moves: 'e4 c5 d4 cxd4 c3', theme: 'White sacrifices a pawn for rapid open-file development' },
  { eco: 'B22', name: 'Sicilian: Alapin Variation', moves: 'e4 c5 c3', theme: 'Prepares a classic e4-d4 pawn center sidestepping mainline theory' },
  { eco: 'B23', name: 'Sicilian: Closed Variation', moves: 'e4 c5 Nc3 Nc6', theme: 'Controlled buildup aiming for f4 kingside attack or g3' },
  { eco: 'B27', name: 'Sicilian: Hyperaccelerated Dragon', moves: 'e4 c5 Nf3 g6', theme: 'Early Bg7 fianchetto contesting the long diagonal' },
  { eco: 'B30', name: 'Sicilian: Rossolimo Attack', moves: 'e4 c5 Nf3 Nc6 Bb5', theme: 'Positional pin seeking structural concessions on c6' },
  { eco: 'B32', name: 'Sicilian: Open', moves: 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4', theme: 'Open tactical battle with central knight outposts' },
  { eco: 'B33', name: 'Sicilian: Sveshnikov Variation', moves: 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5', theme: 'Dynamic e5 thrust accepting a d5 hole for active pieces' },
  { eco: 'B40', name: 'Sicilian: Taimanov / Kan Setup', moves: 'e4 c5 Nf3 e6', theme: 'Flexible e6 setup keeping d5 and Qc7 ideas ready' },
  { eco: 'B50', name: 'Sicilian: Modern Main Line', moves: 'e4 c5 Nf3 d6', theme: 'Controls e5 while preparing Open Sicilian counterplay' },
  { eco: 'B54', name: 'Sicilian: Open (d6)', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3', theme: 'The crossroads of Dragon, Classical, Scheveningen, and Najdorf' },
  { eco: 'B60', name: 'Sicilian: Richter-Rauzer', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 Nc6 Bg5', theme: 'Aggressive opposite-side castling battle' },
  { eco: 'B70', name: 'Sicilian: Dragon Variation', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6', theme: 'Razor-sharp mutual attacks with Black’s Bg7 laser' },
  { eco: 'B76', name: 'Sicilian: Dragon Yugoslav Attack', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be3 Bg7 f3 O-O Qd2 Nc6', theme: 'All-out pawn storm race on opposite wings' },
  { eco: 'B80', name: 'Sicilian: Scheveningen Variation', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 e6', theme: 'Compact small center on d6/e6 resilient against attacks' },
  { eco: 'B90', name: 'Sicilian: Najdorf Variation', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6', theme: 'The Cadillac of defenses: controls b5 and stays endlessly dynamic' },
  { eco: 'B92', name: 'Sicilian: Najdorf Be2', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be2', theme: 'Classical Karpov positional approach' },
  { eco: 'B96', name: 'Sicilian: Najdorf Bg5', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Bg5 e6 f4', theme: 'Deepest tactical battlefield in modern chess' },

  // C00-C19 French Defense
  { eco: 'C00', name: 'French Defense', moves: 'e4 e6', theme: 'Solid preparation for d5, fighting over the dark squares' },
  { eco: 'C01', name: 'French: Exchange Variation', moves: 'e4 e6 d4 d5 exd5 exd5', theme: 'Open e-file symmetry offering smooth development' },
  { eco: 'C02', name: 'French: Advance Variation', moves: 'e4 e6 d4 d5 e5', theme: 'White gains space; Black attacks the d4 base with c5' },
  { eco: 'C03', name: 'French: Tarrasch Variation', moves: 'e4 e6 d4 d5 Nd2', theme: 'Avoids Bb4 pin while supporting e4 flexibly' },
  { eco: 'C11', name: 'French: Classical Variation', moves: 'e4 e6 d4 d5 Nc3 Nf6', theme: 'Direct pressure on e4 inviting Bg5 or e5' },
  { eco: 'C15', name: 'French: Winawer Variation', moves: 'e4 e6 d4 d5 Nc3 Bb4', theme: 'Double-edged battle trading dark-squared bishop for pawn damage' },

  // C20-C99 Open Games (1. e4 e5)
  { eco: 'C20', name: "King's Pawn Game", moves: 'e4 e5', theme: 'Classical open struggle for central squares and rapid development' },
  { eco: 'C21', name: 'Center Game / Danish Gambit', moves: 'e4 e5 d4 exd4 c3', theme: 'Romantic gambit opening both bishop diagonals immediately' },
  { eco: 'C23', name: "Bishop's Opening", moves: 'e4 e5 Bc4', theme: 'Targets f7 immediately without committing the g1 knight' },
  { eco: 'C25', name: 'Vienna Game', moves: 'e4 e5 Nc3', theme: 'Flexible support of e4 preparing f4 or Bc4' },
  { eco: 'C29', name: 'Vienna Gambit', moves: 'e4 e5 Nc3 Nf6 f4', theme: 'Sharp central counter-strike on e5 and f-file' },
  { eco: 'C30', name: "King's Gambit", moves: 'e4 e5 f4', theme: 'Historic romantic sacrifice to open the f-file and build d4' },
  { eco: 'C33', name: "King's Gambit Accepted", moves: 'e4 e5 f4 exf4', theme: 'White gets strong center and open lines vs Black extra pawn' },
  { eco: 'C41', name: 'Philidor Defense', moves: 'e4 e5 Nf3 d6', theme: 'Solid support of e5 favoring compact structural play' },
  { eco: 'C42', name: "Petrov's Defense", moves: 'e4 e5 Nf3 Nf6', theme: 'Symmetrical counterattack equalizing cleanly at top level' },
  { eco: 'C44', name: 'Scotch Game', moves: 'e4 e5 Nf3 Nc6 d4', theme: 'Immediate central rupture creating open tactical play' },
  { eco: 'C45', name: 'Scotch Game: Classical', moves: 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Bc5', theme: 'Dynamic piece pressure against White’s central knight' },
  { eco: 'C47', name: 'Four Knights Game', moves: 'e4 e5 Nf3 Nc6 Nc3 Nf6', theme: 'Classical symmetry stressing sound development' },
  { eco: 'C50', name: 'Italian Game', moves: 'e4 e5 Nf3 Nc6 Bc4', theme: 'Classical attack on f7 and central d5 control' },
  { eco: 'C51', name: 'Italian: Evans Gambit', moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5 b4', theme: 'Brilliant flank pawn sacrifice to build c3-d4 with tempo' },
  { eco: 'C53', name: 'Italian: Giuoco Piano', moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3', theme: 'Patient build-up for d4 or quiet maneuvering (Giuoco Pianissimo)' },
  { eco: 'C55', name: 'Italian: Two Knights Defense', moves: 'e4 e5 Nf3 Nc6 Bc4 Nf6', theme: 'Counterattack against e4 inviting sharp Ng5 or d4 lines' },
  { eco: 'C57', name: 'Italian: Fried Liver / Traxler Arena', moves: 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5', theme: 'Direct assault on the weak f7 square' },
  { eco: 'C60', name: 'Ruy Lopez (Spanish Opening)', moves: 'e4 e5 Nf3 Nc6 Bb5', theme: 'The crown jewel of open games: long-term pressure on Black’s e5 center' },
  { eco: 'C65', name: 'Ruy Lopez: Berlin Defense', moves: 'e4 e5 Nf3 Nc6 Bb5 Nf6', theme: 'Ultra-solid fortress leading to famous Berlin endgames' },
  { eco: 'C68', name: 'Ruy Lopez: Exchange Variation', moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6', theme: 'White trades bishop for superior endgame pawn structure' },
  { eco: 'C78', name: 'Ruy Lopez: Morphy Defense', moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O', theme: 'Classical Spanish tension preparing c3 and d4' },
  { eco: 'C84', name: 'Ruy Lopez: Closed Main Line', moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7', theme: 'Strategic maneuvering around the c3-d4-e4 Spanish center' },
  { eco: 'C89', name: 'Ruy Lopez: Marshall Attack', moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 O-O c3 d5', theme: 'Famous dynamic pawn sacrifice for ferocious kingside initiative' },

  // D00-D99 Closed Games (1. d4 d5)
  { eco: 'D00', name: 'Closed Game', moves: 'd4 d5', theme: 'Classical struggle for central dark squares and c4/e4 breaks' },
  { eco: 'D02', name: 'London System', moves: 'd4 d5 Nf3 Nf6 Bf4', theme: 'Universal solid system with quick e3, c3, Bd3' },
  { eco: 'D04', name: 'Colle System', moves: 'd4 d5 Nf3 Nf6 e3', theme: 'Compact central fortress preparing a later e4 breakthrough' },
  { eco: 'D06', name: "Queen's Gambit", moves: 'd4 d5 c4', theme: 'Challenging Black’s d5 stronghold for central majority' },
  { eco: 'D08', name: 'Albin Countergambit', moves: 'd4 d5 c4 e5', theme: 'Sharp gambit aiming to wedge a pawn on d4' },
  { eco: 'D10', name: 'Slav Defense', moves: 'd4 d5 c4 c6', theme: 'Reinforces d5 without blocking the c8 bishop' },
  { eco: 'D15', name: 'Slav Defense: Main Line', moves: 'd4 d5 c4 c6 Nf3 Nf6 Nc3', theme: 'Balanced classical tension over dxc4 and Bf5' },
  { eco: 'D20', name: "Queen's Gambit Accepted", moves: 'd4 d5 c4 dxc4', theme: 'Black surrenders the center temporarily for rapid c5 counterplay' },
  { eco: 'D30', name: "Queen's Gambit Declined", moves: 'd4 d5 c4 e6', theme: 'Rock-solid classical hold on d5' },
  { eco: 'D35', name: 'QGD: Exchange Variation', moves: 'd4 d5 c4 e6 Nc3 Nf6 cxd5 exd5', theme: 'Minority attack on the queenside vs Black’s kingside play' },
  { eco: 'D37', name: 'QGD: Classical Bf4 / Bg5', moves: 'd4 d5 c4 e6 Nc3 Nf6 Nf3 Be7', theme: 'Deep positional maneuvering of the classical QGD' },
  { eco: 'D43', name: 'Semi-Slav Defense', moves: 'd4 d5 c4 c6 Nf3 Nf6 Nc3 e6', theme: 'Solid triangle pawn wedge ready for sharp Botvinnik/Meran lines' },
  { eco: 'D52', name: 'QGD: Cambridge Springs', moves: 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Nbd7 e3 c6 Nf3 Qa5', theme: 'Tactical queen pin along the a5-e1 diagonal' },
  { eco: 'D70', name: 'Grünfeld Defense', moves: 'd4 Nf6 c4 g6 Nc3 d5', theme: 'Hypermodern strike letting White build a big center to attack it' },
  { eco: 'D85', name: 'Grünfeld: Exchange Variation', moves: 'd4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4 Nxc3 bxc3 Bg7', theme: 'Classic clash: White’s massive pawn center vs Black’s piece pressure' },

  // E00-E99 Indian Defenses (1. d4 Nf6 2. c4 e6 / g6)
  { eco: 'E00', name: 'Catalan Opening', moves: 'd4 Nf6 c4 e6 g3', theme: 'Combining Queen’s Gambit pressure with a powerful g2 bishop' },
  { eco: 'E04', name: 'Catalan: Open Variation', moves: 'd4 Nf6 c4 e6 g3 d5 Bg2 dxc4', theme: 'Long-term positional pressure down the h1-a8 diagonal' },
  { eco: 'E11', name: 'Bogo-Indian Defense', moves: 'd4 Nf6 c4 e6 Nf3 Bb4+', theme: 'Fast development trading or pinning on the dark squares' },
  { eco: 'E12', name: "Queen's Indian Defense", moves: 'd4 Nf6 c4 e6 Nf3 b6', theme: 'Fianchetto control of the critical e4 and d5 squares' },
  { eco: 'E20', name: 'Nimzo-Indian Defense', moves: 'd4 Nf6 c4 e6 Nc3 Bb4', theme: 'One of Black’s premier defenses: controls e4 and threatens Bxc3' },
  { eco: 'E32', name: 'Nimzo-Indian: Classical (4. Qc2)', moves: 'd4 Nf6 c4 e6 Nc3 Bb4 Qc2', theme: 'White preserves pawn structure and claims the bishop pair' },
  { eco: 'E46', name: 'Nimzo-Indian: Rubinstein System', moves: 'd4 Nf6 c4 e6 Nc3 Bb4 e3 O-O', theme: 'Flexible central buildup aiming for d5 or c5 counterplay' },
  { eco: 'E60', name: "King's Indian Defense", moves: 'd4 Nf6 c4 g6', theme: 'Dynamic counterattacking defense aiming for e5 and kingside storms' },
  { eco: 'E62', name: "King's Indian: Fianchetto Variation", moves: 'd4 Nf6 c4 g6 Nc3 Bg7 Nf3 d6 g3', theme: 'Positional containment of Black’s fianchetto bishop' },
  { eco: 'E80', name: "King's Indian: Sämisch Variation", moves: 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 f3', theme: 'Ironclad support of e4 preparing kingside pawn expansion' },
  { eco: 'E90', name: "King's Indian: Classical Main Line", moves: 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5', theme: 'Classic locked-center race: White queenside vs Black kingside mate' },
  { eco: 'E97', name: "King's Indian: Mar del Plata", moves: 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6 d5 Ne7', theme: 'Legendary mutual wing-attack race (White c5 vs Black f5-g5)' }
];

let compiledBook = null;

function ensureCompiledBook() {
  if (compiledBook) return compiledBook;

  const posMap = new Map();

  // Root entry
  const rootBoard = new ChessBoard();
  const rootKey = rootBoard.getPositionKey();
  posMap.set(rootKey, {
    eco: 'A00',
    name: 'Starting Position',
    theme: 'Standard initial setup',
    depth: 0,
    nextMoves: new Map()
  });

  for (const entry of OPENING_ENTRIES) {
    const b = new ChessBoard();
    const tokens = entry.moves.trim().split(/\s+/);
    let valid = true;

    for (let i = 0; i < tokens.length; i++) {
      const sanTok = tokens[i];
      const prevKey = b.getPositionKey();
      const legal = b.generateLegalMoves();
      const move = b.findMoveBySAN(sanTok);
      if (!move) {
        valid = false;
        break;
      }
      const san = b.moveToSAN(move, legal);
      const uci = moveToUciSafe(move);
      const from = algebraicSq(move & 0x7f);
      const to = algebraicSq((move >>> 7) & 0x7f);

      b.makeMove(move);
      const nextKey = b.getPositionKey();

      // Register transition from prevKey -> nextKey
      let prevNode = posMap.get(prevKey);
      if (!prevNode) {
        prevNode = {
          eco: entry.eco,
          name: entry.name,
          theme: entry.theme,
          depth: i,
          nextMoves: new Map()
        };
        posMap.set(prevKey, prevNode);
      }

      const existingMove = prevNode.nextMoves.get(uci);
      if (existingMove) {
        existingMove.weight += 1;
      } else {
        prevNode.nextMoves.set(uci, {
          uci,
          san,
          from,
          to,
          eco: entry.eco,
          name: entry.name,
          weight: 1
        });
      }

      // Register destination node (deepest specific variation wins if exact leaf)
      const isLeaf = i === tokens.length - 1;
      const existingNext = posMap.get(nextKey);
      if (!existingNext) {
        posMap.set(nextKey, {
          eco: entry.eco,
          name: entry.name,
          theme: entry.theme,
          depth: i + 1,
          isExact: isLeaf,
          nextMoves: new Map()
        });
      } else if (isLeaf) {
        existingNext.eco = entry.eco;
        existingNext.name = entry.name;
        existingNext.theme = entry.theme;
        existingNext.isExact = true;
      }
    }

    if (!valid) {
      // Should never occur since all lines above are standard chess moves
      console.warn('Invalid opening sequence skipped:', entry.name);
    }
  }

  compiledBook = posMap;
  return compiledBook;
}

function algebraicSq(sq) {
  return String.fromCharCode(97 + (sq & 7)) + String(8 - (sq >> 4));
}

function moveToUciSafe(m) {
  const from = algebraicSq(m & 0x7f);
  const to = algebraicSq((m >>> 7) & 0x7f);
  const promo = (m >>> 24) & 0x7;
  const pMap = { 2: 'n', 3: 'b', 4: 'r', 5: 'q' };
  return from + to + (promo ? pMap[promo] : '');
}

export function lookupPositionInBook(boardOrFen) {
  const book = ensureCompiledBook();
  const board = typeof boardOrFen === 'string' ? new ChessBoard(boardOrFen) : boardOrFen;
  const key = board.getPositionKey();
  const node = book.get(key);
  if (!node) return null;

  const continuations = Array.from(node.nextMoves.values())
    .sort((a, b) => b.weight - a.weight || a.san.localeCompare(b.san));

  return {
    eco: node.eco,
    name: node.name,
    theme: node.theme,
    depth: node.depth,
    continuations
  };
}

// Walks game history to find the current or deepest recognized opening
export function identifyOpening(gameOrHistory, initialFen) {
  const book = ensureCompiledBook();
  const history = Array.isArray(gameOrHistory) ? gameOrHistory : gameOrHistory.history;
  const startFen = initialFen || gameOrHistory.initialFen;

  let b = new ChessBoard(startFen);
  let lastMatched = book.get(b.getPositionKey()) || null;
  let inBook = !!lastMatched;

  for (let i = 0; i < history.length; i++) {
    const rec = history[i];
    b = new ChessBoard(rec.fenAfter);
    const hit = book.get(b.getPositionKey());
    if (hit) {
      lastMatched = { ...hit, matchedPly: i + 1 };
      inBook = i === history.length - 1;
    } else if (i === history.length - 1) {
      inBook = false;
    }
  }

  const currentHit = book.get(b.getPositionKey());
  const continuations = currentHit
    ? Array.from(currentHit.nextMoves.values()).sort((a, b) => b.weight - a.weight)
    : [];

  return {
    eco: lastMatched?.eco || 'A00',
    name: lastMatched?.name || 'Custom / Unclassified Opening',
    theme: lastMatched?.theme || '',
    inBook: !!currentHit,
    continuations
  };
}

// Weighted random opening book move selector for AI
export function pickOpeningBookMove(board, plyCount = 0, maxBookPly = 14) {
  if (plyCount >= maxBookPly) return null;
  const hit = lookupPositionInBook(board);
  if (!hit || hit.continuations.length === 0) return null;

  const legal = board.generateLegalMoves();
  const validOptions = [];
  let totalWeight = 0;

  for (const cont of hit.continuations) {
    const m = board.findMoveByUCI(cont.uci);
    if (m && legal.includes(m)) {
      const w = cont.weight + 1;
      validOptions.push({ move: m, cont, weight: w });
      totalWeight += w;
    }
  }

  if (validOptions.length === 0) return null;

  let r = Math.random() * totalWeight;
  for (const opt of validOptions) {
    r -= opt.weight;
    if (r <= 0) {
      return opt;
    }
  }
  return validOptions[0];
}
