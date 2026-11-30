import { ShopData } from './types';

export function seedData(now = Date.now()): ShopData {
  const day = 24 * 3600 * 1000;
  const t0 = now - 20 * day;
  return {
    customers: [
      { id: 'c1', name: 'Ramesh Yadav', place: 'Kirana Gali', aliases: ['Ramesh'], createdAt: t0 },
      { id: 'c2', name: 'Ramesh Verma', flat: '604', aliases: ['Ramesh', 'Verma ji', '604'], createdAt: t0 },
      { id: 'c3', name: 'Sunita Sharma', flat: '302', aliases: ['Sharma ji'], callName: 'Sharma ji', createdAt: t0 },
      { id: 'c4', name: 'Anil Mehta', flat: '607', aliases: ['607 wale'], createdAt: t0 },
      { id: 'c5', name: 'Pappu', aliases: [], createdAt: t0 },
    ],
    suppliers: [{ id: 's1', name: 'Raju', aliases: ['Amul wale', 'Amul distributor', 'Amul'] }],
    products: [
      { id: 'p1', name: 'Cold drink', price: 20, aliases: ['cold drink', 'cool drink', 'maaza', 'coke', 'pepsi', 'sprite', 'thums up', 'frooti', 'limca', 'fanta'] },
      { id: 'p2', name: 'Doodh', price: 33, aliases: ['milk', 'doodh', 'dudh', 'amul doodh'] },
      { id: 'p3', name: 'Paani ka can', price: 40, aliases: ['water can', 'paani ka can', 'pani ka can', 'paani can', 'water jar', 'paani ki can', 'bisleri can'] },
    ],
    learned: [],
    ledger: [
      { id: 'e1', ts: t0, customerId: 'c1', kind: 'opening', delta: 340, source: 'app' },
      { id: 'e2', ts: t0, customerId: 'c2', kind: 'opening', delta: 120, source: 'app' },
      { id: 'e3', ts: t0, customerId: 'c3', kind: 'opening', delta: 560, source: 'app' },
      { id: 'e4', ts: t0, customerId: 'c4', kind: 'opening', delta: 1250, source: 'app' },
    ],
    tasks: [],
    orders: [],
    subscriptions: [{ id: 'sub1', customerId: 'c4', item: 'Milk', schedule: 'Every morning, 1 litre', pauses: [] }],
    reviewed: [],
    settings: { lang: 'hi', autoSendFlow: true, speak: true, lockedBalance: false },
  };
}
