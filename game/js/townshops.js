// Enterable shops in the small towns: Sawgrass Landing (Sawgrass Key) and Puerto Ceniza (Cayo Ceniza).
// Each has a real interior (counter, shelves / tables / displays to suit the trade), a clerk who works
// opening hours (the door is locked and the lights go off when it's closed), extra staff in the diners,
// customers who walk in off the street, browse, pay at the counter and leave, and its own stock.
// They join G.shops, so the usual counter menu, shoplifting and hold-ups work in them too.
import * as THREE from 'three';
import { G, pick, rand, toWorld } from './game.js';
import { A, randomLook } from './assets.js';
import * as TX from './textures.js';
import { Person } from './people.js';
import { UI } from './ui.js';
import { gameClock } from './weather.js';
import { SG_SHOP_LOTS } from './islands.js';
import { CZ_SHOP_LOTS, CZ_FLOORS, czHeight } from './ceniza.js';
import { SOL_SHOP_LOTS } from './metro.js';
import { ES_SHOP_LOTS, ES_FLOORS, esHeight } from './esmeralda.js';
import { CE_SHOP_LOTS } from './celeste.js';

const heal = (name, price, value) => ({ name, price, kind: 'heal', value });
const keepsake = (name, price, note) => ({ name, price, kind: 'custom', note, buy: () => {
  G.keepsakes = G.keepsakes || {}; G.keepsakes[name] = (G.keepsakes[name] || 0) + 1;
  UI.notify(`Bought <b>${name}</b>. ${note || 'Into the bag it goes.'}`);
} });
const DEFS = {
  sg_general: { title: 'GLADES GENERAL', sub: 'GROCERIES  •  HARDWARE  •  ICE', bg: '#2f4a2a', fg: '#f0d68a', wall: '#e8dfc8', awning: 0x2f4a2a, hours: [7, 21], style: 'grocery', ext: 0xd9c9a3,
    greet: ['Mornin\'. Ice is in the back.', 'Need anything for the swamp?', 'Bug spray\'s on aisle two. Trust me.'],
    items: [heal('Beef jerky (+20 HP)', 6, 20), heal('Sports drink (+25 HP)', 5, 25), heal('Boiled peanuts (+15 HP)', 4, 15), keepsake('Bug spray', 7, 'The mosquitoes hate you a little less now.'), keepsake('Bag of ice', 3, 'Keeps the drinks cold.'), { name: 'Scratch lottery ticket', price: 20, kind: 'lottery' }] },
  sg_bait: { title: "CAP'N RAY'S", sub: 'BAIT  •  TACKLE  •  LICENSES', bg: '#123a52', fg: '#ffd166', wall: '#9fb8c4', awning: 0x123a52, hours: [5, 19], style: 'bait', ext: 0x7f9aa8,
    greet: ['Shrimp\'s fresh this mornin\'.', 'Snook are bitin\' by the bridge.', 'You fish? No? You will.'],
    items: [keepsake('Live shrimp (a dozen)', 6, 'Bait for the fish market pier.'), keepsake('Fishing rod', 45, 'A good rod. Ray swears by it.'), keepsake('Saltwater fishing licence', 17, 'Legal now.'), heal('Cold soda (+10 HP)', 2, 10), heal('Smoked fish dip (+30 HP)', 9, 30)] },
  sg_souvenir: { title: 'GATOR GIFTS', sub: 'SOUVENIRS  •  T-SHIRTS', bg: '#2a7a3a', fg: '#ffffff', wall: '#f2e6c8', awning: 0x2a7a3a, hours: [9, 18], style: 'souvenir', ext: 0xf2d16b,
    greet: ['Welcome to Gator Gifts!', 'Everything in the bin is two for one.', 'Want a photo with the big gator out front?'],
    items: [{ name: '"I Survived the Glades" T-shirt (new outfit)', price: 35, kind: 'outfit' }, keepsake('Rubber alligator', 12, 'Squeaks when you squeeze it.'), keepsake('Swamp snow globe', 15, 'It snows on an alligator.'), keepsake('Postcard', 2, 'Wish you were here.')] },
  sg_diner: { title: "MAMA LOU'S", sub: 'DINER  •  BREAKFAST ALL DAY', bg: '#b3261e', fg: '#fff3d6', wall: '#f5e6c8', awning: 0xb3261e, hours: [6, 22], style: 'diner', ext: 0xeae0cc,
    greet: ['Sit anywhere, hon.', 'Coffee\'s fresh!', 'Pie of the day is key lime.'],
    items: [heal('Coffee & a slice of pie (+20 HP)', 7, 20), heal('Shrimp & grits (+45 HP)', 13, 45), heal('Key lime pie (+25 HP)', 8, 25), heal('Fried gator bites (+35 HP)', 11, 35), heal('The Big Lou breakfast (+70 HP)', 16, 70)] },
  cz_bakery: { title: 'PANADERÍA LA CENIZA', sub: 'PAN  •  PASTELES  •  CAFÉ', bg: '#7a3e1d', fg: '#ffe7b8', wall: '#f6e3c4', awning: 0x7a3e1d, hours: [6, 15], style: 'bakery', ext: 0xf6d98b,
    greet: ['¡Buenos días! Bread just came out.', 'The empanadas are still warm.', '¿Qué le doy?'],
    items: [heal('Pan dulce (+10 HP)', 2, 10), heal('Empanada de carne (+20 HP)', 4, 20), heal('Tres leches cake (+30 HP)', 6, 30), heal('Café con leche (+10 HP)', 3, 10)] },
  cz_pharmacy: { title: 'FARMACIA VOLCÁN', sub: 'FARMACIA  •  24 HORAS', bg: '#f4f4f0', fg: '#14894a', wall: '#f2f2ee', awning: 0x14894a, hours: [0, 24], style: 'pharmacy', ext: 0xa9d6c4,
    greet: ['Buenas. How can I help?', 'Sunscreen is by the door. You\'ll need it.', 'Open all night, every night.'],
    items: [heal('Painkillers (+40 HP)', 25, 40), heal('First aid kit (full HP)', 60, 100), keepsake('Sunscreen SPF 50', 9, 'No more lobster tan.'), keepsake('Ash mask', 5, 'For when the volcano gets moody.')] },
  cz_surf: { title: 'LAVA SURF CO.', sub: 'BOARDS  •  WETSUITS  •  WAX', bg: '#1d1d1f', fg: '#ff7a3a', wall: '#e6eef2', awning: 0xff7a3a, hours: [8, 19], style: 'surf', ext: 0x9cc3e6,
    greet: ['Swell\'s pumping at the cove, bro.', 'Need wax?', 'Rentals are at Swell Surf on Coral Beach.'],
    items: [{ name: 'Surf gear (new outfit)', price: 90, kind: 'outfit' }, keepsake('Surf wax', 4, 'Smells like coconut.'), keepsake('Polarised sunglasses', 40, 'Cuts the glare off the water.'), keepsake('Lava Surf Co. hoodie', 55, 'Very warm. Very orange.')] },
  cz_cafe: { title: 'CAFÉ CRÁTER', sub: 'CAFÉ  •  TAPAS  •  CERVEZA', bg: '#2b2d31', fg: '#f6c56b', wall: '#efe2cf', awning: 0x8a2c1a, hours: [7, 23], style: 'diner', ext: 0xf0c39a,
    greet: ['¡Bienvenido! Sit, sit.', 'Try the volcano wings. If you dare.', 'Cerveza fría?'],
    items: [heal('Cortado (+10 HP)', 3, 10), heal('Patatas bravas (+25 HP)', 7, 25), heal('Volcano wings (+40 HP)', 12, 40), heal('Paella for one (+65 HP)', 18, 65)] },
  cz_hardware: { title: 'FERRETERÍA EL CONO', sub: 'TOOLS  •  PAINT  •  ROPE', bg: '#c26a12', fg: '#ffffff', wall: '#d9d4c8', awning: 0xc26a12, hours: [8, 18], style: 'hardware', ext: 0xc9e3a1,
    greet: ['What are you fixing?', 'Rope, tape, machetes. We have it all.', 'Pay at the counter, amigo.'],
    items: [{ name: 'Machete', price: 90, kind: 'weapon', value: 'knife' }, { name: 'Crowbar', price: 60, kind: 'weapon', value: 'bat' }, { name: 'Work vest (body armour)', price: 350, kind: 'armor' }, keepsake('Rope (30 m)', 12, 'Always useful.'), keepsake('Torch', 15, 'For caves. Like the one in Solana.')] },
  cz_souvenir: { title: 'RECUERDOS DEL VOLCÁN', sub: 'SOUVENIRS  •  ARTESANÍA', bg: '#5b2a86', fg: '#ffe1a8', wall: '#f4ead8', awning: 0x5b2a86, hours: [9, 20], style: 'souvenir', ext: 0xe6a8c8,
    greet: ['All hand made on the island!', 'Lava rock keychains, only five dollars.', '¡Bienvenidos!'],
    items: [keepsake('Lava rock keychain', 5, 'Genuine volcanic rock. Probably.'), keepsake('Painted clay volcano', 22, 'It even has a little lava.'), keepsake('Hammock', 60, 'Hand woven in the hills.'), { name: '"I ❤ Ceniza" T-shirt (new outfit)', price: 30, kind: 'outfit' }] },
  // ---- Gran Solana's shopping streets
  sol_market: { title: 'SUPERMERCADO SOLANA', sub: 'FRESH  •  GROCERIES  •  DELI', bg: '#0f5c3a', fg: '#ffffff', wall: '#eef0ea', awning: 0x0f5c3a, hours: [7, 23], style: 'grocery', ext: 0xdfe6dc,
    greet: ['Welcome to Supermercado Solana!', 'The deli has fresh empanadas.', 'Aisle three is on sale today.'],
    items: [heal('Deli sandwich (+35 HP)', 8, 35), heal('Fruit cup (+15 HP)', 4, 15), heal('Coconut water (+20 HP)', 3, 20), heal('Rotisserie chicken (+60 HP)', 14, 60), { name: 'Scratch lottery ticket', price: 20, kind: 'lottery' }] },
  sol_pharma: { title: 'FARMACIA DEL SOL', sub: 'FARMACIA  •  24 HORAS', bg: '#ffffff', fg: '#0a7d4f', wall: '#f3f5f2', awning: 0x0a7d4f, hours: [0, 24], style: 'pharmacy', ext: 0xcfe6dc,
    greet: ['Buenas, how can I help?', 'Open all night, every night.', 'Sunscreen is two for one.'],
    items: [heal('Painkillers (+40 HP)', 25, 40), heal('First aid kit (full HP)', 60, 100), heal('Vitamin water (+15 HP)', 4, 15), keepsake('Sunscreen SPF 50', 9, 'No more lobster tan.'), keepsake('Aloe vera gel', 7, 'For the sunburn you already have.')] },
  sol_cafe: { title: 'CAFÉ LAGUNA', sub: 'CAFÉ  •  BRUNCH  •  JUGOS', bg: '#1f3b4d', fg: '#ffd9a0', wall: '#f1e6d6', awning: 0x1f3b4d, hours: [7, 22], style: 'diner', cafe: true, ext: 0xe9d8c0,
    greet: ['¡Hola! Table for one?', 'Try the mango smoothie.', 'Brunch is served all day.'],
    items: [heal('Cafecito (+10 HP)', 3, 10), heal('Mango smoothie (+20 HP)', 6, 20), heal('Avocado toast (+35 HP)', 11, 35), heal('Huevos rancheros (+55 HP)', 14, 55)] },
  sol_taqueria: { title: 'TAQUERÍA EL FARO', sub: 'TACOS  •  BURRITOS  •  HORCHATA', bg: '#e04f1a', fg: '#fff4d6', wall: '#f7e3c9', awning: 0xe04f1a, hours: [10, 24], style: 'diner', ext: 0xf2c48d,
    greet: ['¿Cuántos tacos?', 'Al pastor is fresh off the spit.', 'Salsa verde is the hot one. Careful.'],
    items: [heal('Two tacos al pastor (+25 HP)', 6, 25), heal('Horchata (+10 HP)', 3, 10), heal('Burrito grande (+55 HP)', 11, 55), heal('Nachos supremos (+40 HP)', 9, 40)] },
  sol_bakery: { title: 'DULCE SOLANA', sub: 'PANADERÍA  •  PASTELERÍA', bg: '#c2457a', fg: '#fff0f6', wall: '#fbe8ef', awning: 0xc2457a, hours: [6, 18], style: 'bakery', ext: 0xf7c9da,
    greet: ['The guava pastries just came out!', 'Birthday cake? We have it.', '¡Buenos días!'],
    items: [heal('Pastelito de guayaba (+10 HP)', 2, 10), heal('Croqueta (+15 HP)', 2, 15), heal('Flan (+25 HP)', 5, 25), heal('Whole cake (+70 HP)', 24, 70)] },
  sol_icecream: { title: 'HELADOS BRISA', sub: 'HELADOS  •  PALETAS  •  BATIDOS', bg: '#29b6c8', fg: '#ffffff', wall: '#e6f7fa', awning: 0x29b6c8, hours: [10, 23], style: 'bakery', ext: 0xbfeef2,
    greet: ['What flavour today?', 'Coconut is the local favourite.', 'Free sprinkles on Tuesdays!'],
    items: [heal('Paleta de mango (+10 HP)', 3, 10), heal('Two scoops (+15 HP)', 5, 15), heal('Banana split (+30 HP)', 9, 30), heal('Batido de mamey (+20 HP)', 6, 20)] },
  sol_boutique: { title: 'COSTA BOUTIQUE', sub: 'MODA  •  RESORT WEAR', bg: '#1a1a1a', fg: '#e8c77a', wall: '#f5f1ea', awning: 0x1a1a1a, hours: [10, 21], style: 'souvenir', ext: 0xf0e6d6,
    greet: ['Welcome to Costa.', 'The linen collection just arrived.', 'That would look amazing on you.'],
    items: [{ name: 'Linen resort look (new outfit)', price: 220, kind: 'outfit' }, { name: 'Evening look (new outfit)', price: 380, kind: 'outfit' }, keepsake('Silk scarf', 85, 'Very Costa Dorada.'), keepsake('Designer sunglasses', 160, 'You look expensive now.')] },
  sol_sneakers: { title: 'KICKSTAND', sub: 'SNEAKERS  •  STREETWEAR', bg: '#ff3b5c', fg: '#ffffff', wall: '#eeeeee', awning: 0x222222, hours: [10, 22], style: 'surf', ext: 0xd9d9de,
    greet: ['Fresh drop this morning.', 'What size you looking for?', 'Those are limited, just saying.'],
    items: [{ name: 'Streetwear fit (new outfit)', price: 140, kind: 'outfit' }, keepsake('Limited sneakers', 190, 'Don\'t you dare step in a puddle.'), keepsake('Snapback cap', 35, 'Flat brim, obviously.'), keepsake('Sneaker cleaning kit', 18, 'Keep them fresh.')] },
  sol_electronics: { title: 'VOLTIO ELECTRÓNICA', sub: 'PHONES  •  AUDIO  •  GAMING', bg: '#2546d9', fg: '#ffffff', wall: '#eef1f8', awning: 0x2546d9, hours: [10, 21], style: 'grocery', ext: 0xcfd8ef,
    greet: ['Need a charger? We have every kind.', 'Those headphones are on sale.', 'Ask me about phone cases!'],
    items: [keepsake('Wireless headphones', 120, 'Noise cancelling. The city goes quiet.'), keepsake('Power bank', 35, 'Your phone will never die again.'), keepsake('Phone case (shell pattern)', 20, 'Very island.'), keepsake('Handheld game console', 260, 'Now you have games on your games.'), heal('Energy drink (+15 HP)', 4, 15)] },
  sol_books: { title: 'LIBRERÍA PALMA', sub: 'LIBROS  •  MAPAS  •  CAFÉ', bg: '#3b2a1e', fg: '#f3dca8', wall: '#efe4cf', awning: 0x3b2a1e, hours: [9, 21], style: 'grocery', ext: 0xd9c3a0,
    greet: ['Looking for anything special?', 'The island history section is in the back.', 'Shh... just kidding.'],
    items: [keepsake('Guide to the Verano Isles', 18, 'Every beach, bar and back road.'), keepsake('Paperback thriller', 12, 'A heist on a tropical island. Hmm.'), keepsake('Map of Gran Solana', 6, 'Folded wrong, forever.'), heal('Café con leche (+10 HP)', 3, 10)] },
  sol_gifts: { title: 'SOLANA SOUVENIRS', sub: 'GIFTS  •  POSTCARDS  •  T-SHIRTS', bg: '#f2a516', fg: '#3b1d00', wall: '#fff3d8', awning: 0xf2a516, hours: [9, 22], style: 'souvenir', ext: 0xffe2a3,
    greet: ['Everything says Gran Solana on it!', 'Snow globes with the monument, very popular.', 'Postcards, three for a dollar.'],
    items: [{ name: '"Gran Solana" T-shirt (new outfit)', price: 30, kind: 'outfit' }, keepsake('Monument snow globe', 16, 'It snows on the monument. It never snows here.'), keepsake('Flamingo keychain', 5, 'Pink and proud.'), keepsake('Postcard', 1, 'Wish you were here.')] },
  sol_hardware: { title: 'FERRETERÍA SOLANA', sub: 'TOOLS  •  PAINT  •  GARDEN', bg: '#d35400', fg: '#ffffff', wall: '#dcd6ca', awning: 0xd35400, hours: [7, 19], style: 'hardware', ext: 0xd5cbb8,
    greet: ['What are we fixing today?', 'Hammers are on aisle one.', 'Pay at the counter, amigo.'],
    items: [{ name: 'Machete', price: 90, kind: 'weapon', value: 'knife' }, { name: 'Baseball bat', price: 55, kind: 'weapon', value: 'bat' }, { name: 'Work vest (body armour)', price: 350, kind: 'armor' }, keepsake('Duct tape', 6, 'Fixes everything.'), keepsake('Garden hose', 25, 'For the lawn you don\'t have.')] },
  sol_sports: { title: 'GOLAZO SPORTS', sub: 'FÚTBOL  •  BÉISBOL  •  FITNESS', bg: '#0b7a2b', fg: '#ffffff', wall: '#eaf2ea', awning: 0x0b7a2b, hours: [9, 21], style: 'surf', ext: 0xc9e2cc,
    greet: ['Going to the game tonight?', 'New jerseys just came in.', 'Need a bat? Best wood on the island.'],
    items: [{ name: 'Team jersey (new outfit)', price: 75, kind: 'outfit' }, { name: 'Pro baseball bat', price: 70, kind: 'weapon', value: 'bat' }, { name: 'Padded vest (body armour)', price: 300, kind: 'armor' }, heal('Protein shake (+30 HP)', 7, 30), keepsake('Football', 25, 'Golazo!')] },
  sol_bodega: { title: 'BODEGA 24', sub: 'SNACKS  •  DRINKS  •  LOTTO', bg: '#ffd400', fg: '#111111', wall: '#efece2', awning: 0x111111, hours: [0, 24], style: 'grocery', ext: 0xe5dfc9,
    greet: ['Hey, what you need?', 'Lotto\'s up to a million tonight.', 'Coffee\'s free if you buy a pastry.'],
    items: [heal('Chips & soda (+15 HP)', 4, 15), heal('Cuban sandwich (+45 HP)', 9, 45), heal('Cafecito (+10 HP)', 2, 10), { name: 'Scratch lottery ticket', price: 20, kind: 'lottery' }, keepsake('Phone charger', 12, 'The cheap kind. It works... mostly.')] },
  // ---- Isla Esmeralda: round the plaza in Villa Esmeralda...
  es_cafe: { title: 'CAFÉ COLONIAL', sub: 'CAFÉ  •  DESAYUNOS  •  DULCES', bg: '#2f5a46', fg: '#f6e8bf', wall: '#f3e8d4', awning: 0x2f5a46, hours: [7, 22], style: 'diner', cafe: true, ext: 0xf3d7a0,
    greet: ['¡Buenos días! Sit by the window, the plaza is lovely today.', 'The café de olla is the house special.', 'Churros are fresh.'],
    items: [heal('Café de olla (+10 HP)', 3, 10), heal('Churros con chocolate (+20 HP)', 6, 20), heal('Tostadas & guava jam (+25 HP)', 7, 25), heal('Desayuno colonial (+60 HP)', 15, 60)] },
  es_bakery: { title: 'PANADERÍA LA PLAZA', sub: 'PAN  •  PASTELES  •  DESDE 1890', bg: '#7a3e1d', fg: '#ffe7b8', wall: '#f6e3c4', awning: 0x7a3e1d, hours: [6, 16], style: 'bakery', ext: 0xf0b9a5,
    greet: ['The coconut bread just came out.', 'Same recipe since 1890.', '¿Qué le pongo?'],
    items: [heal('Pan de coco (+10 HP)', 2, 10), heal('Pastel de guayaba (+15 HP)', 3, 15), heal('Quesillo (+25 HP)', 5, 25), heal('Whole rum cake (+60 HP)', 22, 60)] },
  es_artisan: { title: 'ARTESANÍAS ESMERALDA', sub: 'HECHO A MANO  •  SOUVENIRS', bg: '#5b2a86', fg: '#ffe1a8', wall: '#f4ead8', awning: 0x5b2a86, hours: [9, 20], style: 'souvenir', ext: 0xa8d8c8,
    greet: ['Everything here is made on the island.', 'The painted tiles are from the old kilns.', '¡Bienvenidos a la Villa!'],
    items: [keepsake('Hand-painted azulejo tile', 18, 'A little piece of the old town.'), keepsake('Woven palm hat', 25, 'Very sun-proof.'), keepsake('Model of the fort', 40, 'Tiny cannons and all.'), { name: '"Isla Esmeralda" T-shirt (new outfit)', price: 30, kind: 'outfit' }] },
  es_pharmacy: { title: 'BOTICA ANTIGUA', sub: 'FARMACIA  •  DESDE 1851', bg: '#f4f4f0', fg: '#14894a', wall: '#f2f2ee', awning: 0x14894a, hours: [0, 24], style: 'pharmacy', ext: 0xf6f1e4,
    greet: ['Buenas. The oldest pharmacy in the islands.', 'After-sun for the tourists, painkillers for the locals.', 'Open day and night.'],
    items: [heal('Painkillers (+40 HP)', 25, 40), heal('First aid kit (full HP)', 60, 100), keepsake('After-sun lotion', 8, 'Ahh. Much better.'), keepsake('Reef-safe sunscreen', 12, 'The fish thank you.')] },
  es_market: { title: 'COLMADO DEL PUERTO', sub: 'COMESTIBLES  •  FRUTAS  •  RON', bg: '#c26a12', fg: '#ffffff', wall: '#efe6d4', awning: 0xc26a12, hours: [7, 22], style: 'grocery', ext: 0xf4c89c,
    greet: ['The mangoes are from the hill this morning.', '¿Algo más?', 'Cold drinks in the back.'],
    items: [heal('Mango & papaya (+15 HP)', 3, 15), heal('Coconut water (+20 HP)', 3, 20), heal('Pastelitos de queso (+25 HP)', 5, 25), keepsake('Bottle of island rum', 28, 'Aged in the old fort cellars. Supposedly.'), { name: 'Scratch lottery ticket', price: 20, kind: 'lottery' }] },
  es_seafood: { title: 'MARISQUERÍA EL MUELLE', sub: 'PESCADO  •  CEVICHE  •  LANGOSTA', bg: '#123a52', fg: '#ffd166', wall: '#e8f0f2', awning: 0x123a52, hours: [11, 23], style: 'diner', ext: 0x9cc6e8,
    greet: ['Caught this morning, cooked right now.', 'The lobster is worth it, trust me.', 'Table for one?'],
    items: [heal('Ceviche (+25 HP)', 9, 25), heal('Fried snapper (+45 HP)', 14, 45), heal('Garlic shrimp (+40 HP)', 13, 40), heal('Grilled lobster (+80 HP)', 32, 80)] },
  // ...and the Galería Esmeralda on the hotel boulevard
  esr_boutique: { title: 'MAISON JADE', sub: 'RESORT COUTURE', bg: '#0f3a33', fg: '#e8c77a', wall: '#f5f1ea', awning: 0x0f3a33, hours: [10, 22], style: 'souvenir', ext: 0xf6f1e4,
    greet: ['Welcome to Maison Jade.', 'The silk kaftans just arrived from the mainland.', 'That colour is perfect on you.'],
    items: [{ name: 'Silk resort look (new outfit)', price: 480, kind: 'outfit' }, { name: 'White linen suit (new outfit)', price: 650, kind: 'outfit' }, keepsake('Straw tote bag', 140, 'Holds a towel, a book and a cocktail.'), keepsake('Designer sunglasses', 260, 'You look very expensive now.')] },
  esr_jewel: { title: 'JOYERÍA AZUL', sub: 'JOYAS  •  RELOJES  •  PERLAS', bg: '#14202b', fg: '#9fd3ff', wall: '#eef2f6', awning: 0x14202b, hours: [10, 21], style: 'souvenir', ext: 0xe6e6e0,
    greet: ['Good evening. Something special?', 'The emerald pendants are our signature.', 'Everything is insured, naturally.'],
    items: [keepsake('Emerald pendant', 2400, 'It matches the island.'), keepsake('Pearl earrings', 900, 'Classic.'), keepsake('Dive watch', 3200, 'Waterproof to 300 m. You will test this.'), keepsake('Gold anklet', 350, 'For the beach.')] },
  esr_swim: { title: 'AGUA SWIMWEAR', sub: 'BAÑADORES  •  BEACHWEAR', bg: '#29b6c8', fg: '#ffffff', wall: '#e6f7fa', awning: 0x29b6c8, hours: [9, 21], style: 'surf', ext: 0xbfeef2,
    greet: ['Beach day? You need new trunks.', 'Everything is quick-dry.', 'The hats are on sale.'],
    items: [{ name: 'Beachwear (new outfit)', price: 120, kind: 'outfit' }, keepsake('Snorkel set', 45, 'The reef off the pier is incredible.'), keepsake('Beach towel', 30, 'Huge and fluffy.'), keepsake('Sun hat', 35, 'Wide brim, very chic.')] },
  esr_gelato: { title: 'GELATERÍA LUNA', sub: 'GELATO  •  SORBETES  •  CAFÉ', bg: '#f2a5c0', fg: '#3b1d2a', wall: '#fff0f5', awning: 0xf2a5c0, hours: [10, 24], style: 'bakery', ext: 0xfbe8ef,
    greet: ['Try the passion fruit sorbet!', 'Two scoops or three?', 'Pistachio is from Sicily, the coconut is from here.'],
    items: [heal('Two scoops (+15 HP)', 6, 15), heal('Passion fruit sorbet (+15 HP)', 5, 15), heal('Affogato (+15 HP)', 6, 15), heal('Gelato sundae (+35 HP)', 12, 35)] },
  esr_deli: { title: 'MERCADO GOURMET', sub: 'DELI  •  VINOS  •  PICNIC', bg: '#3b2a1e', fg: '#f3dca8', wall: '#efe4cf', awning: 0x3b2a1e, hours: [8, 23], style: 'grocery', ext: 0xd9c3a0,
    greet: ['Picnic for the beach?', 'The jamón is excellent today.', 'Champagne is chilled.'],
    items: [heal('Gourmet sandwich (+40 HP)', 16, 40), heal('Fruit & cheese plate (+30 HP)', 14, 30), heal('Fresh juice (+15 HP)', 7, 15), keepsake('Bottle of champagne', 120, 'For a sunset on the pier.'), keepsake('Picnic hamper', 85, 'Everything for two.')] },

  // ---- Ciudad Celeste: the shops round Torre Celeste Plaza
  ce_market: { title: 'CELESTE FRESH', sub: 'SUPERMARKET  •  DELI  •  24 H', bg: '#0b6e4f', fg: '#ffffff', wall: '#eef3f0', awning: 0x0b6e4f, hours: [0, 24], style: 'grocery', ext: 0xdfe8e3,
    greet: ['Welcome to Celeste Fresh!', 'The sushi counter restocks at six.', 'Open all night, every night.'],
    items: [heal('Deli wrap (+35 HP)', 9, 35), heal('Fresh juice (+15 HP)', 5, 15), heal('Bento box (+50 HP)', 14, 50), heal('Energy drink (+15 HP)', 4, 15), { name: 'Scratch lottery ticket', price: 20, kind: 'lottery' }] },
  ce_cafe: { title: 'SKYLINE COFFEE', sub: 'ESPRESSO  •  BRUNCH  •  VIEWS', bg: '#1c2b3a', fg: '#9fd3ff', wall: '#eef2f6', awning: 0x1c2b3a, hours: [6, 23], style: 'diner', cafe: true, ext: 0xd6e2ee,
    greet: ['Morning! Flat white?', 'Best view of the tower from the window seats.', 'Brunch until three.'],
    items: [heal('Flat white (+10 HP)', 5, 10), heal('Croissant (+15 HP)', 4, 15), heal('Eggs benedict (+45 HP)', 16, 45), heal('Açaí bowl (+30 HP)', 12, 30)] },
  ce_pharmacy: { title: 'FARMACIA CELESTE', sub: 'FARMACIA  •  24 HORAS', bg: '#ffffff', fg: '#0a7d4f', wall: '#f3f5f2', awning: 0x0a7d4f, hours: [0, 24], style: 'pharmacy', ext: 0xcfe6dc,
    greet: ['Buenas, how can I help?', 'Dizzy from the Sky Deck? We have pills for that.', 'Open day and night.'],
    items: [heal('Painkillers (+40 HP)', 25, 40), heal('First aid kit (full HP)', 60, 100), heal('Vitamin water (+15 HP)', 4, 15), keepsake('Sunscreen SPF 50', 9, 'No more lobster tan.')] },
  ce_electronics: { title: 'NEXO TECH', sub: 'PHONES  •  LAPTOPS  •  DRONES', bg: '#2546d9', fg: '#ffffff', wall: '#eef1f8', awning: 0x2546d9, hours: [10, 22], style: 'grocery', ext: 0xcfd8ef,
    greet: ['The new phones just landed.', 'Want to try the drone? Not indoors, please.', 'Ask me about trade-ins.'],
    items: [keepsake('Camera drone', 480, 'For aerial shots of Torre Celeste.'), keepsake('Wireless earbuds', 150, 'The city goes quiet.'), keepsake('Power bank', 35, 'Your phone will never die again.'), keepsake('Smartwatch', 320, 'It counts your steps up the tower.')] },
  ce_boutique: { title: 'ATELIER CIELO', sub: 'MODA  •  DESIGNER', bg: '#111111', fg: '#e8c77a', wall: '#f5f1ea', awning: 0x111111, hours: [10, 22], style: 'souvenir', ext: 0xf0e6d6,
    greet: ['Welcome to Cielo.', 'The new season just arrived.', 'That cut is very you.'],
    items: [{ name: 'Tailored suit (new outfit)', price: 900, kind: 'outfit' }, { name: 'Evening look (new outfit)', price: 650, kind: 'outfit' }, keepsake('Silk tie', 120, 'Sky blue, naturally.'), keepsake('Leather briefcase', 540, 'For deals on the 80th floor.')] },
  ce_sushi: { title: 'KUMO SUSHI', sub: 'SUSHI  •  RAMEN  •  SAKE', bg: '#b3261e', fg: '#ffffff', wall: '#f6eee6', awning: 0x2b2b2b, hours: [11, 24], style: 'diner', ext: 0xe9dcc9,
    greet: ['Irasshaimase!', 'The tuna came in this morning.', 'Ramen is extra spicy today.'],
    items: [heal('Salmon nigiri (+20 HP)', 9, 20), heal('Tonkotsu ramen (+50 HP)', 15, 50), heal('Dragon roll (+40 HP)', 16, 40), heal('Green tea (+5 HP)', 2, 5)] },
  ce_gelato: { title: 'GELATO NUVOLA', sub: 'GELATO  •  CREPES', bg: '#f2a5c0', fg: '#3b1d2a', wall: '#fff0f5', awning: 0xf2a5c0, hours: [10, 24], style: 'bakery', ext: 0xfbe8ef,
    greet: ['Two scoops or three?', 'Try the cloud flavour. It is vanilla, but fluffier.', 'Crêpes are made to order.'],
    items: [heal('Two scoops (+15 HP)', 6, 15), heal('Nutella crêpe (+25 HP)', 8, 25), heal('Affogato (+15 HP)', 6, 15)] },
  ce_books: { title: 'LIBRERÍA ALTURA', sub: 'LIBROS  •  MAPAS  •  CAFÉ', bg: '#3b2a1e', fg: '#f3dca8', wall: '#efe4cf', awning: 0x3b2a1e, hours: [9, 22], style: 'grocery', ext: 0xd9c3a0,
    greet: ['Looking for anything special?', 'The architecture shelf is by the window.', 'We have every map of the Isles.'],
    items: [keepsake('Book: Building Torre Celeste', 38, 'Five years, 520 metres, one very tall crane.'), keepsake('Map of Ciudad Celeste', 6, 'Folded wrong, forever.'), keepsake('Paperback thriller', 12, 'A heist in a skyscraper. Hmm.'), heal('Café con leche (+10 HP)', 3, 10)] },
  ce_sports: { title: 'ALTITUD SPORTS', sub: 'RUNNING  •  FÚTBOL  •  GYM', bg: '#0b7a2b', fg: '#ffffff', wall: '#eaf2ea', awning: 0x0b7a2b, hours: [9, 22], style: 'surf', ext: 0xc9e2cc,
    greet: ['Training for the tower stair race?', 'New boots just came in.', 'Protein shakes are by the till.'],
    items: [{ name: 'Running kit (new outfit)', price: 110, kind: 'outfit' }, { name: 'Pro baseball bat', price: 70, kind: 'weapon', value: 'bat' }, { name: 'Padded vest (body armour)', price: 300, kind: 'armor' }, heal('Protein shake (+30 HP)', 7, 30)] },
  ce_jewel: { title: 'ORO CELESTE', sub: 'JOYAS  •  RELOJES', bg: '#14202b', fg: '#e8c77a', wall: '#eef2f6', awning: 0x14202b, hours: [10, 21], style: 'souvenir', ext: 0xe6e6e0,
    greet: ['Good evening. Something special?', 'The sapphire collection is new.', 'Everything is insured, naturally.'],
    items: [keepsake('Sapphire ring', 3800, 'Sky blue. Of course.'), keepsake('Gold watch', 5200, 'It keeps perfect time 440 m up.'), keepsake('Silver cufflinks', 420, 'Very boardroom.')] },
  ce_burger: { title: 'TOWER BURGER', sub: 'BURGERS  •  SHAKES  •  FRIES', bg: '#ffb300', fg: '#3b1d00', wall: '#fff3d8', awning: 0xd84315, hours: [10, 24], style: 'diner', ext: 0xffe2a3,
    greet: ['Welcome to Tower Burger!', 'The 520 is our tallest burger. Good luck.', 'Shake of the day is mango.'],
    items: [heal('Cheeseburger (+30 HP)', 7, 30), heal('The 520 (+70 HP)', 16, 70), heal('Fries (+15 HP)', 4, 15), heal('Mango shake (+20 HP)', 6, 20)] },
  ce_gifts: { title: 'CELESTE SOUVENIRS', sub: 'GIFTS  •  POSTCARDS  •  T-SHIRTS', bg: '#2f7bd6', fg: '#ffffff', wall: '#eaf3ff', awning: 0x2f7bd6, hours: [9, 23], style: 'souvenir', ext: 0xcfe2ff,
    greet: ['Everything says Celeste on it!', 'The tower snow globe is our best seller.', 'Postcards, three for a dollar.'],
    items: [{ name: '"I Went Up Torre Celeste" T-shirt (new outfit)', price: 30, kind: 'outfit' }, keepsake('Torre Celeste snow globe', 18, 'It snows on the tallest tower in the Isles.'), keepsake('Tower model (1:2000)', 45, 'Still taller than your other souvenirs.'), keepsake('Postcard', 1, 'Wish you were here.')] },
};

const SHOPS = [];
const DUMMY_BLOCK = { town: true };   // so street pedestrians on city blocks never try to path here
const isOpen = (s) => { const h = gameClock().h; return s.hours[0] <= h && h < s.hours[1]; };
const mat = (c, r = 0.85, m = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
const M = {
  dark: mat(0x23252a, 0.6, 0.3), wood: mat(0x7a5534), white: mat(0xf2f0ea), glass: new THREE.MeshPhysicalMaterial({ color: 0x9fc3d6, transparent: true, opacity: 0.35, roughness: 0.05, depthWrite: false }),
  tile: mat(0xa34a2a), red: mat(0xc0392b, 0.6), chrome: mat(0xcfd3d8, 0.2, 0.9), floor: null,
};
const prodCols = [0xe63946, 0xf4a261, 0x2a9d8f, 0xe9c46a, 0x457b9d, 0x8ac926, 0xff595e, 0x6a4c93, 0xffffff];

function buildShop(lot, town) {
  const D0 = DEFS[lot.def || lot.key]; if (!D0) return;
  const W = lot.x1 - lot.x0, D = lot.z1 - lot.z0, cx = (lot.x0 + lot.x1) / 2, cz = (lot.z0 + lot.z1) / 2;
  const a = lot.front === '-z' ? Math.PI : 0;
  // floor height: flat in Sawgrass; on the Ceniza hillside, level with the highest corner
  let fy = town === 'sol' || town === 'ce' ? 0.15 : 0.02;
  if (town === 'cz' || town === 'es') {
    const hf = town === 'cz' ? czHeight : esHeight;
    const hs = [[lot.x0, lot.z0], [lot.x1, lot.z0], [lot.x0, lot.z1], [lot.x1, lot.z1], [cx, cz]].map(([x, z]) => hf(x, z));
    fy = Math.max(...hs) + 0.1;
    (town === 'cz' ? CZ_FLOORS : ES_FLOORS).push({ minX: lot.x0 + 0.2, maxX: lot.x1 - 0.2, minZ: lot.z0 + 0.2, maxZ: lot.z1 - 0.2, y: fy });
  }
  const g = new THREE.Group(); g.position.set(cx, fy, cz); g.rotation.y = a; G.scene.add(g);
  const L = (x, z) => toWorld(cx, cz, a, x, z);
  const col = (x0, x1, z0, z1, y0, y1, extra) => {
    const p = [[x0, z0], [x1, z1]].map(([x, z]) => L(x, z));
    return G.static.add({ minX: Math.min(p[0][0], p[1][0]), maxX: Math.max(p[0][0], p[1][0]), minZ: Math.min(p[0][1], p[1][1]), maxZ: Math.max(p[0][1], p[1][1]), minY: fy + y0, maxY: fy + y1, ...(extra || {}) });
  };
  const box = (w, h, d, m, x, y, z, parent = g) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = m !== M.glass; o.receiveShadow = true; parent.add(o); return o; };
  const ih = 4, H = town === 'cz' || town === 'es' ? 4 + 3.2 * (1 + Math.floor(Math.random() * 2)) : town === 'sol' || town === 'ce' ? 4 + 3.2 * (1 + Math.floor(Math.random() * 3)) : 5.2 + Math.random() * 1.5;
  const t = 0.25, hw = W / 2, hd = D / 2;
  const ext = mat(D0.ext, 0.9);
  // shell: back, sides, front (low walls + big windows either side of the door), upper storeys
  box(W, H, t, ext, 0, H / 2, -hd + t / 2); col(-hw, hw, -hd, -hd + t, 0, H);
  for (const s of [-1, 1]) { box(t, H, D, ext, s * (hw - t / 2), H / 2, 0); col(s > 0 ? hw - t : -hw, s > 0 ? hw : -hw + t, -hd, hd, 0, H); }
  box(W, H - ih, D, ext, 0, ih + (H - ih) / 2, 0);                                   // upper floors (solid)
  box(W, ih - 3.2, t, ext, 0, 3.2 + (ih - 3.2) / 2, hd - t / 2);                     // band over the windows
  for (const s of [-1, 1]) {
    const x0 = s * 1.3, x1 = s * (hw - t), w = Math.abs(x1 - x0), mx = (x0 + x1) / 2;
    box(w, 0.7, t, ext, mx, 0.35, hd - t / 2);
    box(w, 2.5, 0.06, M.glass, mx, 0.7 + 1.25, hd - t / 2);
    col(Math.min(x0, x1), Math.max(x0, x1), hd - t, hd, 0, ih);
    box(0.2, 3.2, 0.3, M.dark, x0, 1.6, hd - t / 2);
  }
  if (town !== 'sg') {   // windows + little balconies on the storeys above
    const winM = mat(0x4f6b7f, 0.2, 0.4);
    for (let y = ih + 1.2; y < H - 1; y += 3.2) for (let k = -1; k <= 1; k++) { box(1.2, 1.5, 0.08, winM, k * W / 3, y + 0.4, hd + 0.02); if (Math.random() < 0.4) { box(1.8, 0.12, 0.8, M.white, k * W / 3, y - 0.4, hd + 0.4); box(1.8, 0.7, 0.05, M.dark, k * W / 3, y - 0.05, hd + 0.8); } }
    box(W + 0.4, 0.4, D + 0.4, M.tile, 0, H + 0.2, 0);
  } else box(W + 0.3, 0.5, D + 0.3, M.dark, 0, H + 0.25, 0);
  // the door: locked when the shop is shut (an invisible barrier that drops below ground when it opens)
  const doorBox = col(-1.3, 1.3, hd - t, hd, 0, ih);
  const doorClosed = box(2.6, 3.2, 0.08, M.glass, 0, 1.6, hd - t / 2);
  // interior: floor, walls, ceiling lights
  const wallM = new THREE.MeshStandardMaterial({ map: TX.interiorWall(D0.wall), roughness: 0.9 }); wallM.map.repeat.set(W / 4, 1);
  const plane = (w, h, m, x, y, z, rx, ry) => { const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); o.position.set(x, y, z); o.rotation.set(rx || 0, ry || 0, 0); g.add(o); return o; };
  plane(W - 2 * t, ih, wallM, 0, ih / 2, -hd + t + 0.01);
  plane(D - 2 * t, ih, wallM, -hw + t + 0.01, ih / 2, 0, 0, Math.PI / 2);
  plane(D - 2 * t, ih, wallM, hw - t - 0.01, ih / 2, 0, 0, -Math.PI / 2);
  if (!M.floor) { M.floor = new THREE.MeshStandardMaterial({ map: TX.interiorFloor(), roughness: 0.6 }); M.floor.map.repeat.set(3, 3); }
  box(W - 0.1, 0.12, D - 0.1, M.floor, 0, -0.04, 0); if (town === 'cz' || town === 'es') box(W, fy + 1, D, ext, 0, -0.1 - (fy + 1) / 2, 0);   // foundation on the slope
  plane(W - 2 * t, D - 2 * t, mat(0xf4f1ea, 0.9), 0, ih - 0.01, 0, Math.PI / 2, 0);
  const lampM = new THREE.MeshStandardMaterial({ color: 0xfff6e0, emissive: 0xfff2d0, emissiveIntensity: 1.2 });
  for (let x = -W / 4; x <= W / 4 + 0.1; x += W / 2) box(0.4, 0.06, D * 0.6, lampM, x, ih - 0.06, 0);
  // sign + awning
  const st = TX.sign(D0.title, D0.sub, D0.bg, D0.fg);
  const signM = new THREE.MeshStandardMaterial({ map: st, emissive: 0xffffff, emissiveMap: st, emissiveIntensity: 0.45, roughness: 0.4 });
  plane(W - 1, 1.1, signM, 0, 3.75, hd + 0.03);
  if (D0.awning && A.awning) {
    const aw = A.awning.clone(true); aw.position.set(0, 3.2, hd + 0.05); aw.scale.x = Math.min(W - 1, 9) / 6;
    const am = mat(D0.awning); aw.traverse((o) => { if (o.isMesh && o.material.name === 'Awning') o.material = am; }); g.add(aw);
  }
  const closedCan = document.createElement('canvas'); closedCan.width = 256; closedCan.height = 96;
  { const c = closedCan.getContext('2d'); c.fillStyle = '#b3261e'; c.fillRect(0, 0, 256, 96); c.fillStyle = '#fff'; c.font = 'bold 40px sans-serif'; c.textAlign = 'center'; c.fillText(town === 'sg' ? 'CLOSED' : 'CERRADO', 128, 50); c.font = '20px sans-serif'; c.fillText(`${D0.hours[0]}:00 – ${D0.hours[1]}:00`, 128, 82); }
  const closedTx = new THREE.CanvasTexture(closedCan); closedTx.colorSpace = THREE.SRGBColorSpace;
  const closedSign = plane(0.9, 0.34, new THREE.MeshBasicMaterial({ map: closedTx }), 0, 1.7, hd - t / 2 + 0.06);
  // ---- fit-out by trade
  const zb = -hd + t, counterX = -W / 4, counterZ = zb + 2.6;
  const shop = {
    type: 'town', key: lot.key, def: lot.def || lot.key, town, info: { ...D0, hint: `Open ${D0.hours[0]}:00 to ${D0.hours[1]}:00  •  Number keys or click  •  E / Esc to leave` }, angle: a, block: DUMMY_BLOCK,
    door: { out: L(0, hd + 2.5), in: L(0, hd - 1.6) }, counter: L(counterX + 0.6, counterZ + 1.05), clerkPos: L(counterX + 0.6, zb + 1.4),
    group: g, shelves: [], racks: [], inside: [], seats: [], robbedUntil: 0, alarmUntil: 0, hours: D0.hours, fy, doorBox, doorClosed, closedSign, signM, lampM,
    street: [L(-16, hd + 3.2), L(16, hd + 3.2)], customers: [], staff: [], light: [...L(0, 0), fy + ih - 0.45],
  };
  const c0 = L(-hw + t, -hd + t), c1 = L(hw - t, hd - t);
  shop.room = { minX: Math.min(c0[0], c1[0]), maxX: Math.max(c0[0], c1[0]), minZ: Math.min(c0[1], c1[1]), maxZ: Math.max(c0[1], c1[1]) };
  const prop = (tpl, x, z, rot = 0) => { if (!tpl) return null; const o = tpl.clone(true); o.position.set(x, 0, z); o.rotation.y = rot; g.add(o); return o; };
  const style = D0.style;
  if (style === 'diner' || style === 'bakery') {
    box(3.2, 1.05, 0.8, M.wood, counterX, 0.52, counterZ); box(3.4, 0.08, 1, mat(0xe8e2d4, 0.4), counterX, 1.08, counterZ); col(counterX - 1.6, counterX + 1.6, counterZ - 0.4, counterZ + 0.4, 0, 1.1);
  } else { prop(A.counter, counterX, counterZ, 0); col(counterX - 1.55, counterX + 1.55, counterZ - 0.42, counterZ + 0.42, 0, 1.1); }
  const shelfRow = (x, z, n) => { for (let i = 0; i < n; i++) { prop(A.shelf, x, z + i * 2.6, 0); col(x - 1.22, x + 1.22, z + i * 2.6 - 0.05, z + i * 2.6 + 0.52, 0, 1.9); shop.shelves.push(L(x, z + i * 2.6 + 1.1)); } };
  if (style === 'diner') {
    for (const [tx, tz] of [[W / 4, zb + 2.4], [W / 4, zb + 5.2], [W / 4 + 0.2, hd - 2.6], [-W / 4 + 0.4, hd - 2.8]]) {
      if (tz > hd - 1.8) continue;
      box(1.3, 0.06, 1.0, mat(0xe9e4d8, 0.4), tx, 0.76, tz); box(0.12, 0.74, 0.12, M.chrome, tx, 0.37, tz); col(tx - 0.65, tx + 0.65, tz - 0.5, tz + 0.5, 0, 0.8);
      for (const s of [-1, 1]) { box(1.3, 0.5, 0.45, M.red, tx, 0.25, tz + s * 0.9); shop.seats.push({ p: L(tx, tz + s * 0.9), h: a + (s > 0 ? Math.PI : 0) }); }
      shop.inside.push(L(tx + 1, tz));
    }
    box(W - 2 * t - 0.2, 0.9, 0.3, mat(0x3a3a3a), 0, 2.4, zb + 0.16); // menu board / shelf
  } else if (style === 'bakery') {
    for (let i = 0; i < 2; i++) {
      const x = W / 4 - 1 + i * 2.4, z = zb + 2.4;
      box(2.2, 0.9, 0.9, M.wood, x, 0.45, z); box(2.2, 0.5, 0.9, M.glass, x, 1.15, z); col(x - 1.1, x + 1.1, z - 0.45, z + 0.45, 0, 1.4);
      for (let k = 0; k < 6; k++) box(0.25, 0.12, 0.18, mat(pick([0xc68642, 0xe0ac69, 0x8d5524, 0xf1c27d])), x - 0.8 + k * 0.32, 0.98, z);
    }
    shop.inside.push(L(W / 4, zb + 4), L(0, hd - 2.5)); shop.shelves.push(L(W / 4, zb + 3.4));
    box(0.9, 0.75, 0.9, M.wood, -W / 4, 0.38, hd - 2.2); shop.seats.push({ p: L(-W / 4 + 0.9, hd - 2.2), h: a - Math.PI / 2 });
  } else {
    shelfRow(W / 4, zb + 2.2, D > 12 ? 2 : 1);
    if (A.fridge) { prop(A.fridge, hw - t - 0.4, hd - 3.2, -Math.PI / 2); col(hw - t - 0.8, hw - t, hd - 3.95, hd - 2.45, 0, 2); }
    shop.inside.push(L(W / 4 - 1.5, zb + 3.6), L(0, hd - 2.6), L(-W / 4, hd - 2.4));
  }
  if (style === 'bait') {
    for (let i = 0; i < 7; i++) { const r = box(0.04, 3.2, 0.04, M.dark, -hw + t + 0.15, 1.8, zb + 3.5 + i * 0.4); r.rotation.x = 0.08; }
    box(2, 0.9, 0.7, mat(0x2a6f97, 0.1, 0.2), -W / 4, 0.75, hd - 2.4); col(-W / 4 - 1, -W / 4 + 1, hd - 2.75, hd - 2.05, 0, 1.2);
  } else if (style === 'surf') {
    for (let i = 0; i < 6; i++) { const b = box(0.55, 2.4, 0.08, mat(prodCols[i % prodCols.length], 0.4), -hw + t + 0.3, 1.25, zb + 3.2 + i * 0.75); b.rotation.z = -0.12; }
  } else if (style === 'souvenir') {
    for (let i = 0; i < 2; i++) { const x = -W / 4 + 0.6, z = hd - 2.4 - i * 2; box(1.6, 1.2, 0.8, M.wood, x, 0.6, z); col(x - 0.8, x + 0.8, z - 0.4, z + 0.4, 0, 1.3); for (let k = 0; k < 5; k++) box(0.25, 0.08, 0.6, mat(prodCols[(k + i * 3) % prodCols.length], 0.9), x - 0.6 + k * 0.3, 1.25, z); }
    if (lot.key === 'sg_souvenir') { const gator = new THREE.Group(); box(3.2, 0.5, 0.8, mat(0x3d5a2a), 0, 0.25, 0, gator); box(1.1, 0.3, 0.5, mat(0x3d5a2a), 2, 0.2, 0, gator); gator.position.set(hw - 2.2, 0, hd + 1.6); gator.rotation.y = 0.2; g.add(gator); }
  } else if (style === 'hardware') {
    for (let k = 0; k < 8; k++) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.3, 10), mat(prodCols[k % prodCols.length], 0.5, 0.3)); c.position.set(-hw + t + 0.3, 0.15 + (k % 2) * 0.32, zb + 3 + Math.floor(k / 2) * 0.4); g.add(c); }
  } else if (style === 'pharmacy') {
    const cross = new THREE.Group(); const gm = new THREE.MeshStandardMaterial({ color: 0x14b85a, emissive: 0x14b85a, emissiveIntensity: 0.8 });
    box(0.25, 0.8, 0.08, gm, 0, 0, 0, cross); box(0.8, 0.25, 0.08, gm, 0, 0, 0, cross); cross.position.set(hw - 0.7, 3.6, hd + 0.3); g.add(cross);
  }
  shop.signText = D0.title;
  G.shops.push(shop);
  SHOPS.push(shop);
}

// ------------------------------------------------------------------ people
function spawnClerk(s) {
  const c = new Person('clerk', s.clerkPos[0], s.clerkPos[1], { heading: s.angle });
  c.shop = s; c.home = [s.clerkPos[0], s.clerkPos[1], s.angle]; c.state = 'idle';
  c.name = pick(s.town === 'cz' ? ['Rosa', 'Ernesto', 'Lupe', 'Joaquín', 'Marisol', 'Teo'] : s.town === 'es' ? ['Inés', 'Rafael', 'Yolanda', 'Esteban', 'Celia', 'Marco', 'Lucía', 'Tomás'] : s.town === 'ce' ? ['Sofía', 'Hiro', 'Valentina', 'Marcus', 'Elena', 'Diego', 'Ana', 'Kenji'] : s.town === 'sol' ? ['Daniela', 'Andrés', 'Kiara', 'Mateo', 'Valeria', 'Jonah', 'Camila', 'Devon'] : ['Ray', 'Darlene', 'Buck', 'Tammy', 'Earl', 'Lou']) + ' (clerk)';
  c.noFreeze = true;
  s.clerk = c;
}
function spawnWaiter(s) {
  const look = { ...randomLook('ped'), shirt: 0xffffff, pants: 0x1a1a1a };
  const w = new Person('ped', s.door.in[0], s.door.in[1], { look });
  w.name = pick(['Bobbie', 'Carmen', 'Jess', 'Pilar']) + ' (waitress)'; w.noFreeze = true; w.walkSpeed = 1.3;
  let goal = null, wait = 0;
  w.task = (p, dt) => {
    if (!isOpen(s)) { leave(p, s); return; }
    if (!goal || (p.goTo(goal[0], goal[1], p.walkSpeed, dt, 7) < 0.5 && (wait -= dt) < 0)) { goal = pick([...s.inside, s.counter]); wait = rand(3, 8); }
    if (Math.random() < dt * 0.02) p.say(pick(['More coffee?', 'Coming right up!', 'Order up!', '¿Algo más?']));
  };
  s.staff.push(w);
}
function leave(p, s) {
  p.pose = null;
  const path = [s.door.in, s.door.out, pick(s.street)];
  p.task = (q, dt) => {
    if (q.pathI === undefined || q.leavePath !== path) { q.leavePath = path; q.pathI = 0; }
    if (q.pathI >= path.length) { q.remove(); return; }
    const t = path[q.pathI]; if (q.goTo(t[0], t[1], q.walkSpeed || 1.3, dt, 7) < 0.6) q.pathI++;
  };
}
function spawnCustomer(s) {
  const st = pick(s.street);
  const p = new Person('ped', st[0], st[1], { look: randomLook('ped') });
  p.walkSpeed = rand(1.1, 1.45); p.noFreeze = true; p.customerOf = s;
  const sit = s.seats.length && Math.random() < 0.7 ? pick(s.seats.filter((x) => !x.taken)) : null;
  if (sit) sit.taken = p;
  const plan = [s.door.out, s.door.in, sit ? sit.p : pick(s.inside), s.counter];
  if (sit) plan.splice(2, 0, s.counter);   // order first, then sit down
  let i = 0, wait = 0;
  p.task = (q, dt) => {
    if (!isOpen(s) || q.dead) { if (sit) sit.taken = null; leave(q, s); return; }
    if (i >= plan.length) { if (sit) sit.taken = null; if (s.clerk && !s.clerk.dead && Math.random() < 0.6) s.clerk.say(pick(['Thanks, come again!', '¡Gracias!', 'Have a good one!', 'See you tomorrow!'])); leave(q, s); return; }
    if (wait > 0) {
      wait -= dt;
      if (plan[i - 1] === s.counter && sit && i - 1 === 2) { /* ordered */ }
      if (wait <= 0) q.pose = null;
      return;
    }
    const tgt = plan[i];
    if (q.goTo(tgt[0], tgt[1], q.walkSpeed, dt, 7) < 0.55) {
      if (tgt === s.counter) { wait = rand(3, 6); if (s.clerk && !s.clerk.dead) q.face(s.clerkPos[0], s.clerkPos[1], 1); if (Math.random() < 0.5) q.say(pick(['One of those, please.', 'Just this, thanks.', '¿Cuánto es?', 'Can I get a coffee?'])); }
      else if (sit && tgt === sit.p) { wait = rand(25, 50); q.heading = sit.h; q.pose = 'sit'; }
      else if (i >= 2) { wait = rand(5, 12); }
      i++;
    }
  };
  s.customers.push(p);
}

// ------------------------------------------------------------------ runtime
export function initTownShops() {
  for (const lot of SG_SHOP_LOTS) buildShop(lot, 'sg');
  for (const lot of CZ_SHOP_LOTS) buildShop(lot, 'cz');
  for (const lot of SOL_SHOP_LOTS) buildShop(lot, 'sol');
  for (const lot of ES_SHOP_LOTS) buildShop(lot, 'es');
  for (const lot of CE_SHOP_LOTS) buildShop(lot, 'ce');
  G.townShops = SHOPS;
  (G.saveExtras || (G.saveExtras = [])).push({ key: 'keepsakes', get: () => G.keepsakes || {}, set: (v) => { G.keepsakes = v || {}; } });
}
let tick = 0;
export function updateTownShops(dt) {
  tick -= dt; if (tick > 0) return; tick = 0.5;
  const P = G.player, pp = P.vehicle ? P.vehicle.pos : P.pos;
  const cp = G.camera.position;
  for (const s of SHOPS) {
    s.group.visible = Math.abs(cp.x - s.door.out[0]) + Math.abs(cp.z - s.door.out[1]) < 1400;   // out of sight past the haze
    const open = isOpen(s);
    if (open !== s.wasOpen) {
      s.wasOpen = open;
      s.doorBox.maxY = open ? -40 : s.fy + 4; s.doorBox.minY = open ? -50 : s.fy;
      s.doorClosed.visible = !open; s.closedSign.visible = !open;
      s.lampM.emissiveIntensity = open ? 1.2 : 0.05; if (!s.lightOn) s.lightOn = s.light.slice(); s.light = open ? s.lightOn : [1e6, 1e6, 0]; s.signM.emissiveIntensity = open ? 0.45 : 0.08;
      if (!open) {   // closing time: the clerk locks up and goes home (unless you're in the middle of something)
        if (s.clerk && !s.clerk.dead && G.robTarget !== s && !(G.menuShop === s)) { s.clerk.remove(); s.clerk = null; }
        s.staff.forEach((w) => !w.dead && leave(w, s)); s.staff = [];
      }
    }
    const near = Math.abs(pp.x - s.door.out[0]) + Math.abs(pp.z - s.door.out[1]) < 170;
    s.customers = s.customers.filter((c) => !c.removed && !c.dead);
    if (!open || !near) {
      if (!near) for (const c of s.customers) c.remove();
      continue;
    }
    if (s.clerk && s.clerk.dead) { s.deadT = s.deadT || G.time; if (G.time - s.deadT > 150) { s.clerk = null; s.deadT = 0; } }   // a new hire after a while
    if ((!s.clerk || s.clerk.removed) && G.time > (s.robbedUntil || 0)) spawnClerk(s);
    if (s.info.style === 'diner' && !s.staff.length) spawnWaiter(s);
    const want = s.info.style === 'diner' ? 4 : 2;
    if (s.customers.length < want && Math.random() < 0.25) spawnCustomer(s);
  }
}
