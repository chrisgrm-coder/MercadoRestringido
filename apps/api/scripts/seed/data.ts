/**
 * Demo catalog definition. Ids are technical (English); names and values are what shoppers
 * see (es-CO). Every brand here is made up: never use real brands or trademarks.
 */

export interface DemoUser {
  email: string;
  name: string;
  nickname: string;
  role: string;
}

export const USERS: DemoUser[] = [
  { email: 'buyer@demo.local', name: 'Bruno Pérez', nickname: 'BRUNO_COMPRAS', role: 'buyer' },
  {
    email: 'seller1@demo.local',
    name: 'Tech Corner',
    nickname: 'TECH_CORNER',
    role: 'buyer,seller',
  },
  { email: 'seller2@demo.local', name: 'Casa Viva', nickname: 'CASA_VIVA', role: 'buyer,seller' },
  { email: 'seller3@demo.local', name: 'Sport Lab', nickname: 'SPORT_LAB', role: 'buyer,seller' },
  {
    email: 'seller4@demo.local',
    name: 'Moda Andina',
    nickname: 'MODA_ANDINA',
    role: 'buyer,seller',
  },
  {
    email: 'seller5@demo.local',
    name: 'Mundo Juguete',
    nickname: 'MUNDO_JUGUETE',
    role: 'buyer,seller',
  },
  { email: 'admin@demo.local', name: 'Ada Admin', nickname: 'ADA_ADMIN', role: 'admin' },
];

export interface AttributeDef {
  id: string;
  name: string;
  type?: 'text' | 'number';
  unit?: string;
}

export const ATTRIBUTES: AttributeDef[] = [
  { id: 'brand', name: 'Marca' },
  { id: 'model', name: 'Modelo' },
  { id: 'color', name: 'Color' },
  { id: 'size', name: 'Talla' },
  { id: 'storage', name: 'Almacenamiento', type: 'number', unit: 'GB' },
  { id: 'ram', name: 'Memoria RAM', type: 'number', unit: 'GB' },
  { id: 'screen', name: 'Tamaño de pantalla', type: 'number', unit: 'pulgadas' },
  { id: 'connectivity', name: 'Conectividad' },
  { id: 'material', name: 'Material' },
  { id: 'power', name: 'Potencia', type: 'number', unit: 'W' },
  { id: 'capacity', name: 'Capacidad', type: 'number', unit: 'L' },
  { id: 'gender', name: 'Género' },
  { id: 'age', name: 'Edad recomendada' },
  { id: 'players', name: 'Cantidad de jugadores' },
  { id: 'volume', name: 'Contenido', type: 'number', unit: 'ml' },
];

const COLORS = ['Negro', 'Blanco', 'Azul', 'Rojo', 'Gris', 'Verde', 'Rosado', 'Beige'];
const SHOE_SIZES = ['36', '37', '38', '39', '40', '41', '42', '43'];
const CLOTHING_SIZES = ['XS', 'S', 'M', 'L', 'XL'];
const JEAN_SIZES = ['28', '30', '32', '34', '36'];

/** How a leaf category's listings are generated. */
export interface LeafSpec {
  id: string;
  name: string;
  seller: 1 | 2 | 3 | 4 | 5;
  /** Product nouns used in titles, e.g. "Licuadora". */
  kinds: string[];
  brands: string[];
  /** Price range in major units of COP. */
  price: [number, number];
  /** Extra (non-variation) attributes and their possible values; all become search facets. */
  attrs?: Record<string, string[]>;
  /** An attribute whose value is appended to the title, e.g. "128 GB". */
  titleAttr?: string;
  /** Variation attributes: every listing gets combinations of these values. */
  variation?: Record<string, string[]>;
}

export interface RootSpec {
  id: string;
  name: string;
  leaves: LeafSpec[];
}

export const CATALOG: RootSpec[] = [
  {
    id: 'electronics',
    name: 'Tecnología',
    leaves: [
      {
        id: 'electronics-phones',
        name: 'Celulares y smartphones',
        seller: 1,
        kinds: ['Celular'],
        brands: ['Nova', 'Orion', 'Kairo', 'Lumio'],
        price: [499_000, 3_499_000],
        attrs: { storage: ['64 GB', '128 GB', '256 GB'], ram: ['4 GB', '6 GB', '8 GB'] },
        titleAttr: 'storage',
        variation: { color: ['Negro', 'Azul', 'Blanco', 'Verde'] },
      },
      {
        id: 'electronics-phone-accessories',
        name: 'Accesorios para celulares',
        seller: 1,
        kinds: ['Funda', 'Cargador', 'Protector de pantalla', 'Soporte para carro', 'Cable USB-C'],
        brands: ['Nova', 'Kairo', 'Voltio'],
        price: [14_900, 119_000],
        attrs: { color: COLORS.slice(0, 5) },
      },
      {
        id: 'electronics-laptops',
        name: 'Portátiles',
        seller: 1,
        kinds: ['Portátil', 'Ultrabook'],
        brands: ['Atlas', 'Zephyr', 'Kodo'],
        price: [1_899_000, 6_499_000],
        attrs: { ram: ['8 GB', '16 GB', '32 GB'], storage: ['256 GB', '512 GB', '1024 GB'] },
        titleAttr: 'ram',
      },
      {
        id: 'electronics-computer-accessories',
        name: 'Accesorios de computación',
        seller: 1,
        kinds: [
          'Mouse inalámbrico',
          'Teclado mecánico',
          'Base refrigerante',
          'Hub USB-C',
          'Cámara web',
        ],
        brands: ['Kodo', 'Voltio', 'Atlas'],
        price: [39_000, 389_000],
        attrs: { connectivity: ['Bluetooth', 'USB', 'Inalámbrico 2,4 GHz'] },
      },
      {
        id: 'electronics-tablets',
        name: 'Tablets',
        seller: 1,
        kinds: ['Tablet'],
        brands: ['Lumio', 'Orion'],
        price: [699_000, 2_899_000],
        attrs: { screen: ['8', '10,1', '11'], storage: ['64 GB', '128 GB'] },
        titleAttr: 'storage',
      },
      {
        id: 'electronics-audio',
        name: 'Audio',
        seller: 1,
        kinds: [
          'Audífonos inalámbricos',
          'Parlante portátil',
          'Barra de sonido',
          'Audífonos de diadema',
        ],
        brands: ['Sonora', 'Bambuco', 'Eco'],
        price: [89_000, 1_299_000],
        attrs: { connectivity: ['Bluetooth', 'Cable 3,5 mm'], color: ['Negro', 'Blanco', 'Azul'] },
      },
      {
        id: 'electronics-tv',
        name: 'Televisores',
        seller: 1,
        kinds: ['Smart TV'],
        brands: ['Visio', 'Panora'],
        price: [1_099_000, 5_999_000],
        attrs: { screen: ['32', '43', '50', '55', '65'] },
        titleAttr: 'screen',
      },
      {
        id: 'electronics-gaming',
        name: 'Consolas y videojuegos',
        seller: 1,
        kinds: ['Control inalámbrico', 'Consola portátil', 'Silla gamer', 'Audífonos gamer'],
        brands: ['Arcadia', 'Pixelia'],
        price: [149_000, 2_199_000],
        attrs: { color: ['Negro', 'Rojo', 'Blanco'] },
      },
    ],
  },
  {
    id: 'home',
    name: 'Hogar y Muebles',
    leaves: [
      {
        id: 'home-kitchen',
        name: 'Cocina',
        seller: 2,
        kinds: [
          'Juego de ollas',
          'Sartén',
          'Cuchillo de chef',
          'Tabla de picar',
          'Recipientes herméticos',
        ],
        brands: ['Fogón', 'Cocinarte', 'Sazón'],
        price: [39_000, 649_000],
        attrs: { material: ['Acero inoxidable', 'Aluminio', 'Vidrio', 'Bambú'] },
      },
      {
        id: 'home-furniture',
        name: 'Muebles',
        seller: 2,
        kinds: ['Silla de comedor', 'Escritorio', 'Biblioteca', 'Mesa de noche', 'Sofá'],
        brands: ['Madera Viva', 'Nido'],
        price: [189_000, 2_899_000],
        attrs: {
          material: ['Pino', 'Roble', 'Metal', 'MDF'],
          color: ['Natural', 'Blanco', 'Negro'],
        },
      },
      {
        id: 'home-decor',
        name: 'Decoración',
        seller: 2,
        kinds: [
          'Espejo redondo',
          'Cuadro decorativo',
          'Jarrón de cerámica',
          'Reloj de pared',
          'Tapete',
        ],
        brands: ['Tierra', 'Alma Deco'],
        price: [49_000, 459_000],
        attrs: { material: ['Cerámica', 'Madera', 'Metal', 'Algodón'] },
      },
      {
        id: 'home-bedding',
        name: 'Ropa de cama',
        seller: 2,
        kinds: ['Juego de sábanas', 'Edredón', 'Almohada', 'Cobija'],
        brands: ['Sueño Andino', 'Algodón Real'],
        price: [69_000, 489_000],
        attrs: {
          size: ['Sencilla', 'Doble', 'Queen', 'King'],
          material: ['Algodón', 'Microfibra'],
        },
      },
      {
        id: 'home-lighting',
        name: 'Iluminación',
        seller: 2,
        kinds: ['Lámpara de escritorio', 'Lámpara de pie', 'Bombillo inteligente', 'Tira LED'],
        brands: ['Luma', 'Faro'],
        price: [29_000, 389_000],
        attrs: { power: ['9 W', '12 W', '40 W'] },
      },
    ],
  },
  {
    id: 'appliances',
    name: 'Electrodomésticos',
    leaves: [
      {
        id: 'appliances-small',
        name: 'Pequeños electrodomésticos',
        seller: 2,
        kinds: ['Licuadora', 'Freidora de aire', 'Cafetera', 'Sanduchera', 'Hervidor eléctrico'],
        brands: ['Brisa', 'Hogarix', 'Turbo Casa'],
        price: [99_000, 899_000],
        attrs: { power: ['600 W', '1000 W', '1500 W'], capacity: ['1,5 L', '3,5 L', '5 L'] },
      },
      {
        id: 'appliances-cleaning',
        name: 'Aspiradoras y limpieza',
        seller: 2,
        kinds: ['Aspiradora sin cable', 'Robot aspirador', 'Trapeadora a vapor'],
        brands: ['Hogarix', 'Turbo Casa'],
        price: [299_000, 1_899_000],
        attrs: { power: ['120 W', '600 W', '1400 W'] },
      },
      {
        id: 'appliances-climate',
        name: 'Ventiladores y climatización',
        seller: 2,
        kinds: ['Ventilador de pie', 'Ventilador de torre', 'Calefactor', 'Purificador de aire'],
        brands: ['Brisa', 'Hogarix'],
        price: [119_000, 1_299_000],
        attrs: { power: ['45 W', '60 W', '1500 W'] },
      },
    ],
  },
  {
    id: 'sports',
    name: 'Deportes y Fitness',
    leaves: [
      {
        id: 'sports-fitness',
        name: 'Fitness',
        seller: 3,
        kinds: [
          'Mancuernas',
          'Tapete de yoga',
          'Bandas de resistencia',
          'Pesa rusa',
          'Banco de ejercicio',
        ],
        brands: ['Andina', 'Cóndor', 'Pico'],
        price: [39_000, 1_499_000],
        attrs: { material: ['Hierro', 'PVC', 'Látex', 'Neopreno'] },
      },
      {
        id: 'sports-cycling',
        name: 'Ciclismo',
        seller: 3,
        kinds: [
          'Bicicleta todoterreno',
          'Bicicleta urbana',
          'Casco de ciclismo',
          'Luces para bicicleta',
        ],
        brands: ['Rueda', 'Cumbre'],
        price: [49_000, 3_499_000],
        attrs: { color: ['Negro', 'Rojo', 'Azul', 'Blanco'] },
      },
      {
        id: 'sports-camping',
        name: 'Camping',
        seller: 3,
        kinds: ['Carpa', 'Sleeping', 'Linterna frontal', 'Termo', 'Morral de trekking'],
        brands: ['Nómada', 'Páramo'],
        price: [39_000, 899_000],
        attrs: { capacity: ['1 L', '30 L', '50 L'] },
      },
      {
        id: 'sports-soccer',
        name: 'Fútbol',
        seller: 3,
        kinds: ['Guayos', 'Balón de fútbol', 'Canilleras', 'Guantes de arquero'],
        brands: ['Golazo', 'Tiki'],
        price: [49_000, 489_000],
        variation: { size: ['38', '39', '40', '41', '42'] },
      },
      {
        id: 'sports-swimming',
        name: 'Natación',
        seller: 3,
        kinds: ['Gafas de natación', 'Gorro de natación', 'Vestido de baño'],
        brands: ['Marea', 'Delfín'],
        price: [29_000, 249_000],
        attrs: { gender: ['Mujer', 'Hombre', 'Unisex'] },
      },
    ],
  },
  {
    id: 'fashion',
    name: 'Ropa y Calzado',
    leaves: [
      {
        id: 'fashion-shoes',
        name: 'Calzado',
        seller: 3,
        kinds: ['Tenis para correr', 'Tenis urbanos', 'Botas', 'Sandalias'],
        brands: ['Kumbia', 'Urbano', 'Andina'],
        price: [89_000, 599_000],
        attrs: { gender: ['Mujer', 'Hombre', 'Unisex'] },
        variation: { color: ['Negro', 'Blanco', 'Azul'], size: SHOE_SIZES },
      },
      {
        id: 'fashion-tshirts',
        name: 'Camisetas',
        seller: 4,
        kinds: ['Camiseta básica', 'Camiseta estampada', 'Polo'],
        brands: ['Kumbia', 'Caribe Wear', 'Ruana'],
        price: [39_000, 159_000],
        attrs: { gender: ['Mujer', 'Hombre', 'Unisex'], material: ['Algodón', 'Poliéster'] },
        variation: { color: ['Negro', 'Blanco', 'Gris', 'Verde'], size: CLOTHING_SIZES },
      },
      {
        id: 'fashion-jackets',
        name: 'Chaquetas',
        seller: 4,
        kinds: ['Chaqueta impermeable', 'Chaqueta de jean', 'Buzo con capota'],
        brands: ['Ruana', 'Urbano'],
        price: [119_000, 489_000],
        attrs: { gender: ['Mujer', 'Hombre', 'Unisex'] },
        variation: { color: ['Negro', 'Azul', 'Beige'], size: CLOTHING_SIZES },
      },
      {
        id: 'fashion-jeans',
        name: 'Jeans',
        seller: 4,
        kinds: ['Jean slim', 'Jean recto', 'Jean mom'],
        brands: ['Caribe Wear', 'Urbano'],
        price: [99_000, 259_000],
        attrs: { gender: ['Mujer', 'Hombre'] },
        variation: { size: JEAN_SIZES },
      },
      {
        id: 'fashion-bags',
        name: 'Bolsos y morrales',
        seller: 4,
        kinds: ['Morral', 'Bolso de mano', 'Riñonera', 'Maleta de viaje'],
        brands: ['Mochila Sur', 'Ruana'],
        price: [59_000, 699_000],
        attrs: { material: ['Cuero', 'Lona', 'Poliéster'], color: ['Negro', 'Café', 'Azul'] },
      },
    ],
  },
  {
    id: 'beauty',
    name: 'Belleza y Cuidado Personal',
    leaves: [
      {
        id: 'beauty-hair',
        name: 'Cuidado del cabello',
        seller: 4,
        kinds: ['Secador de pelo', 'Plancha alisadora', 'Shampoo', 'Acondicionador'],
        brands: ['Bella Flor', 'Café Natural'],
        price: [24_000, 459_000],
        attrs: { volume: ['250 ml', '400 ml', '1000 ml'] },
      },
      {
        id: 'beauty-skin',
        name: 'Cuidado de la piel',
        seller: 4,
        kinds: ['Protector solar', 'Crema hidratante', 'Sérum facial', 'Limpiador facial'],
        brands: ['Esencia', 'Café Natural'],
        price: [29_000, 189_000],
        attrs: { volume: ['30 ml', '50 ml', '200 ml'] },
      },
      {
        id: 'beauty-fragrances',
        name: 'Perfumes',
        seller: 4,
        kinds: ['Perfume', 'Colonia', 'Body mist'],
        brands: ['Esencia', 'Bella Flor'],
        price: [59_000, 459_000],
        attrs: { gender: ['Mujer', 'Hombre', 'Unisex'], volume: ['50 ml', '100 ml'] },
      },
    ],
  },
  {
    id: 'toys',
    name: 'Juegos y Juguetes',
    leaves: [
      {
        id: 'toys-building',
        name: 'Bloques de construcción',
        seller: 5,
        kinds: ['Set de bloques', 'Bloques magnéticos', 'Kit de construcción'],
        brands: ['Bloquito', 'Juguetón'],
        price: [49_000, 389_000],
        attrs: { age: ['3+ años', '6+ años', '8+ años'] },
      },
      {
        id: 'toys-boardgames',
        name: 'Juegos de mesa',
        seller: 5,
        kinds: ['Juego de mesa', 'Rompecabezas 1000 piezas', 'Juego de cartas', 'Ajedrez'],
        brands: ['Ludo Andes', 'Juguetón'],
        price: [29_000, 249_000],
        attrs: { players: ['1 a 4', '2 a 6', '2'], age: ['6+ años', '10+ años', '14+ años'] },
      },
      {
        id: 'toys-dolls',
        name: 'Muñecas y figuras',
        seller: 5,
        kinds: ['Muñeca', 'Figura de acción', 'Peluche', 'Casa de muñecas'],
        brands: ['Juguetón', 'Bloquito'],
        price: [39_000, 459_000],
        attrs: { age: ['3+ años', '5+ años'] },
      },
    ],
  },
  {
    id: 'tools',
    name: 'Herramientas',
    leaves: [
      {
        id: 'tools-power',
        name: 'Herramientas eléctricas',
        seller: 2,
        kinds: ['Taladro percutor', 'Pulidora', 'Sierra caladora', 'Atornillador inalámbrico'],
        brands: ['Taller Pro', 'Herramax', 'Fuerte'],
        price: [149_000, 899_000],
        attrs: { power: ['500 W', '750 W', '1200 W'] },
      },
      {
        id: 'tools-hand',
        name: 'Herramientas manuales',
        seller: 2,
        kinds: ['Juego de destornilladores', 'Caja de herramientas', 'Llave inglesa', 'Martillo'],
        brands: ['Fuerte', 'Taller Pro'],
        price: [29_000, 389_000],
        attrs: { material: ['Acero al carbono', 'Cromo vanadio'] },
      },
      {
        id: 'tools-garden',
        name: 'Jardín',
        seller: 2,
        kinds: ['Manguera expandible', 'Podadora', 'Kit de jardinería', 'Matera'],
        brands: ['Herramax', 'Tierra'],
        price: [29_000, 1_299_000],
      },
    ],
  },
  {
    id: 'babies',
    name: 'Bebés',
    leaves: [
      {
        id: 'babies-strollers',
        name: 'Coches y sillas para carro',
        seller: 5,
        kinds: ['Coche de paseo', 'Silla para carro', 'Cargador ergonómico'],
        brands: ['Pasito', 'Arrullo'],
        price: [189_000, 1_499_000],
        attrs: { color: ['Gris', 'Negro', 'Azul'] },
      },
      {
        id: 'babies-feeding',
        name: 'Alimentación del bebé',
        seller: 5,
        kinds: ['Silla de comer', 'Set de teteros', 'Esterilizador', 'Vajilla infantil'],
        brands: ['Arrullo', 'Pasito'],
        price: [39_000, 489_000],
      },
      {
        id: 'babies-toys',
        name: 'Juguetes para bebés',
        seller: 5,
        kinds: ['Gimnasio para bebé', 'Sonajero', 'Móvil para cuna', 'Libro de tela'],
        brands: ['Arrullo', 'Juguetón'],
        price: [29_000, 289_000],
        attrs: { age: ['0+ meses', '6+ meses', '12+ meses'] },
      },
    ],
  },
];

/**
 * The 40 hand-written v0.1 listings (ids …01 to …40), kept so existing orders and tests still
 * point to real products. Brand and category may be refined; stock is never reset.
 * [category, title, price COP, stock, condition, brand]
 */
export type ClassicListing = [string, string, number, number, 'new' | 'used', string];

export const CLASSIC_LISTINGS: ClassicListing[] = [
  ['electronics-phones', 'Celular Nova X 128 GB, pantalla de 6,5"', 1_299_900, 12, 'new', 'Nova'],
  ['electronics-phones', 'Celular Nova Lite 64 GB, dual SIM', 749_900, 25, 'new', 'Nova'],
  ['electronics-phones', 'Celular Orion Pro 256 GB, triple cámara', 2_499_900, 5, 'new', 'Orion'],
  ['electronics-phones', 'Celular Nova X 128 GB, reacondicionado', 899_900, 3, 'used', 'Nova'],
  [
    'electronics-phone-accessories',
    'Cargador rápido 33 W con cable USB-C',
    59_900,
    80,
    'new',
    'Voltio',
  ],
  [
    'electronics-phone-accessories',
    'Funda antigolpes para celular, transparente',
    24_900,
    150,
    'new',
    'Kairo',
  ],
  ['electronics-laptops', 'Portátil Atlas 14" 16 GB RAM 512 GB SSD', 3_799_900, 6, 'new', 'Atlas'],
  ['electronics-laptops', 'Portátil Atlas 15" 8 GB RAM 256 GB SSD', 2_799_900, 9, 'new', 'Atlas'],
  ['electronics-laptops', 'Ultrabook Zephyr 13" en aluminio, 1 kg', 4_999_900, 2, 'new', 'Zephyr'],
  [
    'electronics-computer-accessories',
    'Soporte para portátil en aluminio, ajustable',
    89_900,
    40,
    'new',
    'Kodo',
  ],
  [
    'electronics-audio',
    'Audífonos inalámbricos con cancelación de ruido',
    299_900,
    30,
    'new',
    'Sonora',
  ],
  ['electronics-audio', 'Audífonos de diadema, 40 h de batería', 399_900, 14, 'new', 'Sonora'],
  ['electronics-audio', 'Parlante portátil resistente al agua IPX7', 219_900, 22, 'new', 'Bambuco'],
  ['electronics-audio', 'Tornamesa con preamplificador integrado', 849_900, 1, 'used', 'Eco'],
  ['home-kitchen', 'Juego de sartenes antiadherentes, 3 piezas', 149_900, 35, 'new', 'Fogón'],
  ['appliances-small', 'Hervidor eléctrico 1,7 L en acero inoxidable', 109_900, 28, 'new', 'Brisa'],
  ['appliances-small', 'Cafetera espresso 15 bar con espumador', 949_900, 7, 'new', 'Hogarix'],
  ['home-kitchen', 'Cuchillo de chef 20 cm en acero forjado', 89_900, 18, 'new', 'Cocinarte'],
  ['home-kitchen', 'Recipientes de vidrio para alimentos, set de 5', 69_900, 60, 'new', 'Sazón'],
  ['appliances-small', 'Batidora de pedestal 5 L, 10 velocidades', 649_900, 4, 'new', 'Turbo Casa'],
  ['home-furniture', 'Silla ergonómica de oficina con soporte lumbar', 789_900, 10, 'new', 'Nido'],
  ['home-furniture', 'Biblioteca en pino macizo, 5 entrepaños', 429_900, 8, 'new', 'Madera Viva'],
  ['home-furniture', 'Mesa de centro con acabado en roble', 329_900, 5, 'new', 'Madera Viva'],
  ['home-furniture', 'Escritorio eléctrico de pie, 140 x 70 cm', 1_499_900, 3, 'new', 'Nido'],
  ['home-furniture', 'Poltrona vintage restaurada', 489_900, 1, 'used', 'Nido'],
  ['sports-fitness', 'Mancuernas ajustables 2 x 20 kg', 529_900, 9, 'new', 'Andina'],
  ['sports-fitness', 'Tapete de yoga 6 mm antideslizante', 64_900, 70, 'new', 'Pico'],
  ['sports-fitness', 'Bandas de resistencia, set de 5 niveles', 42_900, 90, 'new', 'Pico'],
  ['sports-fitness', 'Caminadora plegable, 12 km/h', 2_299_900, 2, 'new', 'Cóndor'],
  [
    'sports-fitness',
    'Pesa rusa (kettlebell) 12 kg en hierro fundido',
    114_900,
    16,
    'new',
    'Andina',
  ],
  ['sports-cycling', 'Bicicleta todoterreno rin 29, 21 cambios', 1_799_900, 4, 'new', 'Cumbre'],
  [
    'sports-cycling',
    'Bicicleta urbana rin 28, 7 cambios, con canasta',
    1_299_900,
    6,
    'new',
    'Rueda',
  ],
  ['sports-cycling', 'Casco de ciclismo con luz trasera', 139_900, 25, 'new', 'Rueda'],
  ['sports-cycling', 'Bomba de piso con manómetro', 52_900, 30, 'new', 'Cumbre'],
  [
    'sports-cycling',
    'Bicicleta de ruta talla 54, horquilla de carbono',
    2_949_900,
    1,
    'used',
    'Cumbre',
  ],
  ['fashion-shoes', 'Tenis para correr en malla transpirable', 259_900, 40, 'new', 'Kumbia'],
  ['fashion-shoes', 'Tenis de trail running impermeables', 359_900, 15, 'new', 'Andina'],
  ['fashion-shoes', 'Tenis de lona blancos clásicos', 129_900, 55, 'new', 'Urbano'],
  ['fashion-shoes', 'Botas de cuero con cordones', 459_900, 8, 'new', 'Urbano'],
  ['fashion-shoes', 'Botas de senderismo talla 42, poco uso', 194_900, 1, 'used', 'Andina'],
];

/** Hex fill for generated pictures of each color value (fallbacks cycle through PALETTE). */
export const COLOR_HEX: Record<string, string> = {
  Negro: '#1c1917',
  Blanco: '#e7e5e4',
  Azul: '#1d4ed8',
  Rojo: '#be123c',
  Gris: '#6b7280',
  Verde: '#047857',
  Rosado: '#db2777',
  Beige: '#c8b28a',
  Café: '#78350f',
  Natural: '#b45309',
};

export const PALETTE = [
  '#0f766e',
  '#b45309',
  '#1d4ed8',
  '#7c3aed',
  '#be123c',
  '#047857',
  '#4338ca',
];
