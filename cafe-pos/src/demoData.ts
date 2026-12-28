import {
  Category,
  Customer,
  DiscountRule,
  MenuItem,
  ModifierGroup,
  Operator,
  Order,
  Reservation,
  RestaurantSettings,
  RestaurantTable,
  Shift,
  StockLogEntry,
  WaitlistEntry,
} from './types';

export const DISH_IMAGES_BASE_URL = '/dishes';
export const BUNDLED_CATALOG_VERSION = '2026.12.26-zuno-cafe-v1';

export function normalizeDishImageUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (
    trimmed.startsWith('/') ||
    trimmed.startsWith('data:') ||
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://')
  ) {
    return trimmed;
  }
  return trimmed.startsWith('dishes/') ? `/${trimmed}` : `${DISH_IMAGES_BASE_URL}/${trimmed}`;
}

export interface PhotoLibraryEntry {
  file: string;
  sourceItemId: string;
  alt: string;
}

export const initialSettings: RestaurantSettings = {
  name: 'Zuno Star Cafe',
  restaurantName: 'Zuno Star Cafe',
  address: '',
  phone: '',
  receiptHeader: 'Shakes, Coffee & More',
  receiptFooter: 'Thank you! Visit Zuno Star Cafe again.',
  receiptTaxId: '',
  timezone: 'Asia/Kolkata (IST)',
  currency: '₹',
  taxRatePercent: 0,
  serviceChargeEnabled: false,
  serviceChargePercent: 0,
  receiptPrefix: 'ZUNO-',
  nextReceiptNumber: 1,
  kdsWarnMinutes: 8,
  kdsLateMinutes: 15,
  registerTileStyle: 'photo',
  defaultOrderType: 'takeaway',
  printerName: '',
  autoPrintOnPay: false,
  autoPrintKotOnPay: false,
  compReasons: [
    'Kitchen error',
    'Long wait',
    'Guest not satisfied',
    'VIP / goodwill',
    'Staff meal',
  ],
};

export const initialOperators: Operator[] = [
  { id: 'op-1', name: 'Counter', initials: 'CT', active: true, role: 'manager', pin: '1234' },
];

export const initialCategories: Category[] = [
  { id: 'cold-coffee', name: 'Cold Coffee', sortOrder: 1, visible: true },
  { id: 'mojito', name: 'Mojito', sortOrder: 2, visible: true },
  { id: 'chocolate-shake', name: 'Chocolate Shake', sortOrder: 3, visible: true },
  { id: 'shake', name: 'Shake', sortOrder: 4, visible: true },
  { id: 'ice-cream', name: 'Ice Cream', sortOrder: 5, visible: true },
  { id: 'hot-chocolate-ice-cream', name: 'Hot Chocolate Ice Cream', sortOrder: 6, visible: true },
  { id: 'sundaes', name: 'Sundaes', sortOrder: 7, visible: true },
  { id: 'burger', name: 'Burger', sortOrder: 8, visible: true },
  { id: 'pasta', name: 'Pasta', sortOrder: 9, visible: true },
  { id: 'maggie', name: 'Maggie', sortOrder: 10, visible: true },
  { id: 'fries', name: 'Fries', sortOrder: 11, visible: true },
  { id: 'wrap', name: 'Wrap', sortOrder: 12, visible: true },
  { id: 'sandwich', name: 'Sandwich', sortOrder: 13, visible: true },
  { id: 'kids-special', name: "Kid's Special", sortOrder: 14, visible: true },
  { id: 'pizza-special', name: 'Pizza Special', sortOrder: 15, visible: true },
];

export const initialModifierGroups: ModifierGroup[] = [
  {
    id: 'mod-shake-style',
    name: 'Shake Style',
    selectionType: 'single',
    minRequired: 0,
    maxAllowed: 1,
    options: [
      { id: 'shake-regular', name: 'Regular Shake', priceDeltaCents: 0 },
      { id: 'shake-icecream', name: 'Ice Cream Shake', priceDeltaCents: 3000 },
    ],
  },
  {
    id: 'mod-icecream-40',
    name: 'Serving Style',
    selectionType: 'single',
    minRequired: 0,
    maxAllowed: 1,
    options: [
      { id: 'ic40-scoop', name: 'Ice Cream', priceDeltaCents: 0 },
      { id: 'ic40-shake', name: 'Ice Cream Shake', priceDeltaCents: 4000 },
    ],
  },
  {
    id: 'mod-icecream-50',
    name: 'Serving Style',
    selectionType: 'single',
    minRequired: 0,
    maxAllowed: 1,
    options: [
      { id: 'ic50-scoop', name: 'Ice Cream', priceDeltaCents: 0 },
      { id: 'ic50-shake', name: 'Ice Cream Shake', priceDeltaCents: 5000 },
    ],
  },
];

function cafeItem(
  id: string,
  code: string,
  name: string,
  category: string,
  priceRupees: number,
  station: MenuItem['station'],
  modifierGroupIds: string[] = [],
  imageFile: string | null = null
): MenuItem {
  return {
    id,
    code,
    name,
    category,
    description: '',
    priceCents: Math.round(priceRupees * 100),
    taxCategory: 'exempt',
    station,
    available: true,
    archived: false,
    ingredientsAllergens: '',
    modifierGroupIds,
    image: normalizeDishImageUrl(imageFile),
    imageAlt: name,
    trackStock: false,
    stockOnHand: 0,
    parLevel: 0,
    lowStockAt: 0,
    autoEightySixed: false,
  };
}

export const initialMenuItems: MenuItem[] = [
  // Cold Coffee
  cafeItem('item-cc-1', 'CC01', 'Cold Coffee', 'cold-coffee', 80, 'bar', [], 'cold-coffee.jpg'),
  cafeItem('item-cc-2', 'CC02', 'Hard Coffee', 'cold-coffee', 90, 'bar', [], 'hard-coffee.jpg'),
  cafeItem('item-cc-3', 'CC03', 'Choco Frape', 'cold-coffee', 90, 'bar', [], 'choco-frape.jpg'),
  cafeItem('item-cc-4', 'CC04', 'Butterscotch Coffee', 'cold-coffee', 90, 'bar', [], 'butterscotch-coffee.jpg'),
  cafeItem('item-cc-5', 'CC05', 'Kit Kat Coffee', 'cold-coffee', 90, 'bar', [], 'kit-kat-coffee.jpg'),
  cafeItem('item-cc-6', 'CC06', 'Mexican Brownie', 'cold-coffee', 120, 'bar', [], 'mexican-brownie-coffee.jpg'),
  cafeItem('item-cc-7', 'CC07', 'Coffee with Ice Cream', 'cold-coffee', 120, 'bar', [], 'coffee-with-ice-cream.jpg'),

  // Mojito
  cafeItem('item-mj-1', 'MJ01', 'Mint Mojito', 'mojito', 70, 'bar', [], 'mint-mojito.jpg'),
  cafeItem('item-mj-2', 'MJ02', 'Blue Lagoon', 'mojito', 70, 'bar', [], 'blue-lagoon-mojito.jpg'),
  cafeItem('item-mj-3', 'MJ03', 'Strawberry Mojito', 'mojito', 70, 'bar', [], 'strawberry-mojito.jpg'),
  cafeItem('item-mj-4', 'MJ04', 'Mojito Cocktail', 'mojito', 70, 'bar', [], 'mojito-cocktail.jpg'),
  cafeItem('item-mj-5', 'MJ05', 'Watermelon Mojito', 'mojito', 70, 'bar', [], 'watermelon-mojito.jpg'),

  // Chocolate Shake
  cafeItem('item-cs-1', 'CS01', 'Brownie Shake', 'chocolate-shake', 120, 'bar', [], 'brownie-shake.jpg'),
  cafeItem('item-cs-2', 'CS02', 'Belgium Chips Shake', 'chocolate-shake', 120, 'bar', [], 'belgium-chips-shake.jpg'),
  cafeItem('item-cs-3', 'CS03', 'Kit Kat Crunch Shake', 'chocolate-shake', 120, 'bar', [], 'kit-kat-crunch-shake.jpg'),
  cafeItem('item-cs-4', 'CS04', 'Nutella Shake', 'chocolate-shake', 120, 'bar', [], 'nutella-shake.jpg'),
  cafeItem('item-cs-5', 'CS05', 'Mud Brownie Shake', 'chocolate-shake', 120, 'bar', [], 'mud-brownie-shake.jpg'),

  // Shake
  cafeItem('item-sh-1', 'SH01', 'Vanilla Shake', 'shake', 90, 'bar', ['mod-shake-style'], 'vanilla-shake.jpg'),
  cafeItem('item-sh-2', 'SH02', 'Oreo Shake', 'shake', 90, 'bar', ['mod-shake-style'], 'oreo-shake.jpg'),
  cafeItem('item-sh-3', 'SH03', 'Strawberry Shake', 'shake', 90, 'bar', ['mod-shake-style'], 'strawberry-shake.jpg'),
  cafeItem('item-sh-4', 'SH04', 'Chocolate Crunch Shake', 'shake', 90, 'bar', ['mod-shake-style'], 'chocolate-crunch-shake.jpg'),
  cafeItem('item-sh-5', 'SH05', 'Butterscotch Shake', 'shake', 90, 'bar', ['mod-shake-style'], 'butterscotch-shake.jpg'),
  cafeItem('item-sh-6', 'SH06', 'Black Currant Shake', 'shake', 90, 'bar', ['mod-shake-style'], 'black-currant-shake.jpg'),
  cafeItem('item-sh-7', 'SH07', 'Pineapple Shake', 'shake', 90, 'bar', ['mod-shake-style'], 'pineapple-shake.jpg'),
  cafeItem('item-sh-8', 'SH08', 'Gulkand Shake', 'shake', 90, 'bar', ['mod-shake-style'], 'gulkand-shake.jpg'),
  cafeItem('item-sh-9', 'SH09', 'Kesar Pista Shake', 'shake', 100, 'bar', ['mod-shake-style'], 'kesar-pista-shake.jpg'),
  cafeItem('item-sh-10', 'SH10', 'Sitafal Shake', 'shake', 100, 'bar', ['mod-shake-style'], 'sitafal-shake.jpg'),
  cafeItem('item-sh-11', 'SH11', 'Kaju Anjeer Shake', 'shake', 100, 'bar', ['mod-shake-style'], 'kaju-anjeer-shake.jpg'),

  // Ice Cream
  cafeItem('item-ic-1', 'IC01', 'Vanilla Ice Cream', 'ice-cream', 50, 'pastry', ['mod-icecream-40'], 'vanilla-ice-cream.jpg'),
  cafeItem('item-ic-2', 'IC02', 'Strawberry Ice Cream', 'ice-cream', 60, 'pastry', ['mod-icecream-40'], 'strawberry-ice-cream.jpg'),
  cafeItem('item-ic-3', 'IC03', 'Chocolate Ice Cream', 'ice-cream', 60, 'pastry', ['mod-icecream-40'], 'chocolate-ice-cream.jpg'),
  cafeItem('item-ic-4', 'IC04', 'Kesar Pista Ice Cream', 'ice-cream', 60, 'pastry', ['mod-icecream-40'], 'kesar-pista-ice-cream.jpg'),
  cafeItem('item-ic-5', 'IC05', 'Oreo Ice Cream', 'ice-cream', 60, 'pastry', ['mod-icecream-40'], 'oreo-ice-cream.jpg'),
  cafeItem('item-ic-6', 'IC06', 'Butterscotch Ice Cream', 'ice-cream', 60, 'pastry', ['mod-icecream-40'], 'butterscotch-ice-cream.jpg'),
  cafeItem('item-ic-7', 'IC07', 'American Nuts Ice Cream', 'ice-cream', 70, 'pastry', ['mod-icecream-50'], 'american-nuts-ice-cream.jpg'),

  // Hot Chocolate Ice Cream
  cafeItem('item-hc-1', 'HC01', 'Sizzler Brownie', 'hot-chocolate-ice-cream', 180, 'pastry', [], 'sizzler-brownie.jpg'),

  // Sundaes
  cafeItem('item-sd-1', 'SD01', "Kid's Special Sundae", 'sundaes', 180, 'pastry', [], 'kids-special-sundae.jpg'),
  cafeItem('item-sd-2', 'SD02', 'Nutella Fudge', 'sundaes', 180, 'pastry', [], 'nutella-fudge-sundae.jpg'),
  cafeItem('item-sd-3', 'SD03', 'Death By Chocolate', 'sundaes', 180, 'pastry', [], 'death-by-chocolate.jpg'),

  // Burger
  cafeItem('item-bg-1', 'BG01', 'Crunchy Veg Burger', 'burger', 80, 'grill', [], 'crunchy-veg-burger.jpg'),
  cafeItem('item-bg-2', 'BG02', 'Veggie Delight Burger', 'burger', 80, 'grill', [], 'veggie-delight-burger.jpg'),
  cafeItem('item-bg-3', 'BG03', 'Tandoori Smokie Burger', 'burger', 90, 'grill', [], 'tandoori-smokie-burger.jpg'),
  cafeItem('item-bg-4', 'BG04', 'Double Decker Burger', 'burger', 110, 'grill', [], 'double-decker-burger.jpg'),

  // Pasta
  cafeItem('item-ps-1', 'PS01', 'White Sauce Pasta', 'pasta', 120, 'grill', [], 'white-sauce-pasta.jpg'),
  cafeItem('item-ps-2', 'PS02', 'Red Sauce Pasta', 'pasta', 120, 'grill', [], 'red-sauce-pasta.jpg'),
  cafeItem('item-ps-3', 'PS03', 'Tandoori Smokie Pasta', 'pasta', 120, 'grill', [], 'tandoori-smokie-pasta.jpg'),
  cafeItem('item-ps-4', 'PS04', 'Creamy Makhani Pasta', 'pasta', 120, 'grill', [], 'creamy-makhani-pasta.jpg'),

  // Maggie
  cafeItem('item-mg-1', 'MG01', 'Veg Maggie', 'maggie', 80, 'grill', [], 'veg-maggie.jpg'),
  cafeItem('item-mg-2', 'MG02', 'Veg Cheese Maggie', 'maggie', 90, 'grill', [], 'veg-cheese-maggie.jpg'),
  cafeItem('item-mg-3', 'MG03', 'Szechwan Maggie', 'maggie', 100, 'grill', [], 'szechwan-maggie.jpg'),

  // Fries
  cafeItem('item-fr-1', 'FR01', 'French Fries', 'fries', 90, 'fry', [], 'french-fries.jpg'),
  cafeItem('item-fr-2', 'FR02', 'Peri Peri Fries', 'fries', 100, 'fry', [], 'peri-peri-fries.jpg'),
  cafeItem('item-fr-3', 'FR03', 'Crispy Fries', 'fries', 100, 'fry', [], 'crispy-fries.jpg'),
  cafeItem('item-fr-4', 'FR04', 'Cheesy Fries', 'fries', 120, 'fry', [], 'cheesy-fries.jpg'),

  // Wrap
  cafeItem('item-wr-1', 'WR01', 'Classic Wrap', 'wrap', 70, 'grill', [], 'classic-wrap.jpg'),
  cafeItem('item-wr-2', 'WR02', 'Aloo Tikki Wrap', 'wrap', 80, 'grill', [], 'aloo-tikki-wrap.jpg'),
  cafeItem('item-wr-3', 'WR03', 'Paneer Tikka Wrap', 'wrap', 80, 'grill', [], 'paneer-tikka-wrap.jpg'),
  cafeItem('item-wr-4', 'WR04', 'Spicy Wrap', 'wrap', 80, 'grill', [], 'spicy-wrap.jpg'),

  // Sandwich
  cafeItem('item-sw-1', 'SW01', 'Grilled Sandwich', 'sandwich', 100, 'grill', [], 'grilled-sandwich.jpg'),
  cafeItem('item-sw-2', 'SW02', 'Cheese Chilli Sandwich', 'sandwich', 120, 'grill', [], 'cheese-chilli-sandwich.jpg'),
  cafeItem('item-sw-3', 'SW03', 'Spicy Pizza Sandwich', 'sandwich', 120, 'grill', [], 'spicy-pizza-sandwich.jpg'),
  cafeItem('item-sw-4', 'SW04', 'Paneer Delight Sandwich', 'sandwich', 120, 'grill', [], 'paneer-delight-sandwich.jpg'),
  cafeItem('item-sw-5', 'SW05', 'Classic Pizza Sandwich', 'sandwich', 140, 'grill', [], 'classic-pizza-sandwich.jpg'),

  // Kid's Special
  cafeItem('item-ks-1', 'KS01', 'Potato Smiles', 'kids-special', 90, 'fry', [], 'potato-smiles.jpg'),
  cafeItem('item-ks-2', 'KS02', 'Mom Fries', 'kids-special', 90, 'fry', [], 'mom-fries.jpg'),
  cafeItem('item-ks-3', 'KS03', 'Cheese Ball', 'kids-special', 100, 'fry', [], 'cheese-ball.jpg'),

  // Pizza Special
  cafeItem('item-pz-1', 'PZ01', 'Margherita Pizza', 'pizza-special', 150, 'grill', [], 'margherita-pizza.jpg'),
  cafeItem('item-pz-2', 'PZ02', 'Cheese and Corn Pizza', 'pizza-special', 180, 'grill', [], 'cheese-and-corn-pizza.jpg'),
  cafeItem('item-pz-3', 'PZ03', 'Onion and Capsicum Pizza', 'pizza-special', 180, 'grill', [], 'onion-and-capsicum-pizza.jpg'),
  cafeItem('item-pz-4', 'PZ04', 'Paneer Makhani Pizza', 'pizza-special', 200, 'grill', [], 'paneer-makhani-pizza.jpg'),
  cafeItem('item-pz-5', 'PZ05', 'Punjabi Pizza', 'pizza-special', 200, 'grill', [], 'punjabi-pizza.jpg'),
  cafeItem('item-pz-6', 'PZ06', 'Olive Paneer Pizza', 'pizza-special', 200, 'grill', [], 'olive-paneer-pizza.jpg'),
  cafeItem('item-pz-7', 'PZ07', 'Tandoori Pizza', 'pizza-special', 230, 'grill', [], 'tandoori-pizza.jpg'),
];

export const PHOTO_LIBRARY: PhotoLibraryEntry[] = initialMenuItems
  .filter((item) => item.image && item.image.startsWith(`${DISH_IMAGES_BASE_URL}/`))
  .map((item) => ({
    file: (item.image as string).slice(DISH_IMAGES_BASE_URL.length + 1),
    sourceItemId: item.id,
    alt: item.imageAlt || item.name,
  }));

export function getBundledCatalog() {
  return {
    version: BUNDLED_CATALOG_VERSION,
    categories: initialCategories.map((c) => ({ ...c })),
    modifierGroups: initialModifierGroups.map((g) => ({
      ...g,
      options: g.options.map((o) => ({ ...o })),
    })),
    menuItems: initialMenuItems.map((m) => ({
      ...m,
      modifierGroupIds: [...m.modifierGroupIds],
    })),
  };
}

export const initialTables: RestaurantTable[] = [
  { id: 't-1', number: 1, area: 'Dining room', capacity: 2, shape: 'square', status: 'available', currentOrderId: null },
  { id: 't-2', number: 2, area: 'Dining room', capacity: 2, shape: 'square', status: 'available', currentOrderId: null },
  { id: 't-3', number: 3, area: 'Dining room', capacity: 4, shape: 'round', status: 'available', currentOrderId: null },
  { id: 't-4', number: 4, area: 'Dining room', capacity: 4, shape: 'round', status: 'available', currentOrderId: null },
  { id: 't-5', number: 5, area: 'Patio', capacity: 4, shape: 'square', status: 'available', currentOrderId: null },
  { id: 't-6', number: 6, area: 'Patio', capacity: 6, shape: 'booth', status: 'available', currentOrderId: null },
];

export function buildSeed(now: Date): {
  settings: RestaurantSettings;
  operators: Operator[];
  categories: Category[];
  modifierGroups: ModifierGroup[];
  menuItems: MenuItem[];
  tables: RestaurantTable[];
  customers: Customer[];
  orders: Order[];
  orderHistory: Order[];
  shifts: Shift[];
  reservations: Reservation[];
  waitlist: WaitlistEntry[];
  discountRules: DiscountRule[];
  stockLog: StockLogEntry[];
  currentRegisterOrderId: string;
} {
  const isoNow = now.toISOString();
  const defaultShift: Shift = {
    id: 'shift-default',
    operatorId: initialOperators[0].id,
    operatorName: initialOperators[0].name,
    openedAt: isoNow,
    closedAt: null,
    openingFloatCents: 0,
    status: 'open',
    cashSalesCents: 0,
    cashRefundsCents: 0,
    paidInCents: 0,
    paidOutCents: 0,
    expectedCashCents: 0,
    countedCashCents: null,
    varianceCents: null,
    varianceNote: null,
    movements: [],
  };

  return {
    settings: {
      ...initialSettings,
      registerTileStyle: initialMenuItems.some((m) => Boolean(m.image))
        ? 'photo'
        : initialSettings.registerTileStyle,
    },
    operators: initialOperators.map((o) => ({ ...o })),
    categories: initialCategories.map((c) => ({ ...c })),
    modifierGroups: initialModifierGroups.map((g) => ({
      ...g,
      options: g.options.map((o) => ({ ...o })),
    })),
    menuItems: initialMenuItems.map((m) => ({
      ...m,
      modifierGroupIds: [...m.modifierGroupIds],
    })),
    tables: initialTables.map((t) => ({ ...t })),
    customers: [],
    orders: [],
    orderHistory: [],
    shifts: [defaultShift],
    reservations: [],
    waitlist: [],
    discountRules: [],
    stockLog: [],
    currentRegisterOrderId: '',
  };
}
