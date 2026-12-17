// Business module of each test file, with the Spanish name used in the reports.
const NAMES = {
  catalog: 'Catálogo y publicaciones',
  identity: 'Cuentas y perfil',
  ordering: 'Carrito y compras',
  payments: 'Pagos',
  questions: 'Preguntas y respuestas',
  search: 'Búsqueda',
  shipping: 'Envíos',
  wallet: 'Billetera y reembolsos',
  platform: 'Plataforma',
  web: 'Sitio web',
  psp: 'Medio de pago simulado',
  money: 'Dinero',
  e2e: 'Recorridos completos (E2E)',
};

/** Integration tests are not in a module folder. Add new files here. */
const INTEGRATION = {
  app: 'platform',
  cart: 'ordering',
  checkout: 'ordering',
  'pending-payments': 'payments',
  pictures: 'catalog',
  product: 'catalog',
  profile: 'identity',
  purchase: 'ordering',
  questions: 'questions',
  recommendations: 'catalog',
  'search-index': 'search',
  search: 'search',
  'seller-listings': 'catalog',
  shipping: 'shipping',
  cancellation: 'ordering',
  'payment-recovery': 'payments',
  wallet: 'wallet',
  'money-release': 'wallet',
};

const ROOTS = [
  ['apps/api/src/', 'platform'],
  ['apps/web/', 'web'],
  ['apps/fake-psp/', 'psp'],
  ['packages/money/', 'money'],
  ['e2e/', 'e2e'],
];

export function moduleOf(file) {
  const id =
    /^apps\/api\/src\/modules\/([^/]+)\//.exec(file)?.[1] ??
    INTEGRATION[/^apps\/api\/test\/(.+)\.int\.test\.ts$/.exec(file)?.[1]] ??
    ROOTS.find(([prefix]) => file.startsWith(prefix))?.[1];
  // A module that is not listed yet still gets its own group.
  return NAMES[id] ?? id ?? file;
}
